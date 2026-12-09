-- 0023_insurance_certificates.sql
-- Vendor insurance certificates: a store uploads its certificate of insurance, staff check it
-- against the document and approve or reject it. An approved, unexpired certificate gives the
-- store the public "Insurance certificate verified" badge (through verification_records, like
-- every other badge). This records that the store holds a policy; it never makes an order
-- "insured" (see src/modules/protection).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('insurance-certificates', 'insurance-certificates', false, 3145728, '{application/pdf,image/webp,image/jpeg,image/png}')
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
-- No storage policies: only the service role (server code) reads and writes this bucket.

alter table public.vendor_insurance_certificates
  add column if not exists document_sha256 text,
  add column if not exists submitted_by uuid references public.profiles (id),
  add column if not exists review_note text;
create index if not exists vendor_insurance_pending_idx on public.vendor_insurance_certificates (created_at)
  where review_status = 'pending';
create index if not exists vendor_insurance_org_idx on public.vendor_insurance_certificates (organization_id, created_at desc);

-- Submissions go through the server (file hash, path checks), not direct inserts.
drop policy if exists vendor_insurance_submit on public.vendor_insurance_certificates;

-- The document and policy facts are fixed once submitted; only the review fields change.
create or replace function app.insurance_certificate_fixed() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'insurance_certificates_kept'; end if;
  if (new.organization_id, new.coverage_type, new.insured_legal_name, new.insurer_name, new.policy_number,
      new.limit_cents, new.effective_on, new.expires_on, new.document_path, new.document_sha256, new.submitted_by, new.created_at)
     is distinct from
     (old.organization_id, old.coverage_type, old.insured_legal_name, old.insurer_name, old.policy_number,
      old.limit_cents, old.effective_on, old.expires_on, old.document_path, old.document_sha256, old.submitted_by, old.created_at) then
    raise exception 'insurance_certificate_fixed';
  end if;
  return new;
end $$;
drop trigger if exists insurance_certificate_fixed on public.vendor_insurance_certificates;
create trigger insurance_certificate_fixed before update or delete on public.vendor_insurance_certificates
  for each row execute function app.insurance_certificate_fixed();

-- Brings the store's insurance badge in line with its certificates: verified until the latest
-- expiry of its approved, unexpired certificates; revoked when none is left.
create or replace function app.refresh_insurance_badge(p_org uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_until date;
  v_latest public.verification_outcome;
begin
  select max(expires_on) into v_until from vendor_insurance_certificates
  where organization_id = p_org and review_status = 'verified' and expires_on > current_date;
  select outcome into v_latest from verification_records
  where organization_id = p_org and kind = 'insurance' and is_sandbox = false
  order by decided_at desc limit 1;
  -- clock_timestamp: several decisions in one transaction must still order correctly.
  if v_until is not null then
    insert into verification_records (organization_id, kind, outcome, evidence_summary, decided_by_profile_id, decided_at, expires_at, is_sandbox)
    values (p_org, 'insurance', 'verified', jsonb_build_object('source', 'insurance_certificate_review'), p_actor, clock_timestamp(),
            (v_until + 1)::timestamp at time zone 'America/Moncton', false);
  elsif v_latest = 'verified' then
    insert into verification_records (organization_id, kind, outcome, evidence_summary, decided_by_profile_id, decided_at, is_sandbox)
    values (p_org, 'insurance', 'revoked', jsonb_build_object('source', 'insurance_certificate_review'), p_actor, clock_timestamp(), false);
  end if;
end $$;

create or replace function public.submit_insurance_certificate(
  p_org uuid, p_actor uuid, p_coverage_type text, p_insured_legal_name text, p_insurer_name text,
  p_policy_number text, p_limit_cents bigint, p_effective_on date, p_expires_on date,
  p_document_path text, p_sha256 text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from organization_members where organization_id = p_org and profile_id = p_actor and role in ('owner', 'manager')) then
    raise exception 'not_authorized';
  end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'invalid_hash'; end if;
  if p_document_path !~ ('^' || p_org::text || '/[0-9a-f-]{36}\.(pdf|webp|jpg|png)$') then raise exception 'invalid_path'; end if;
  if coalesce(btrim(p_insured_legal_name), '') = '' or coalesce(btrim(p_insurer_name), '') = '' or coalesce(btrim(p_policy_number), '') = '' then
    raise exception 'missing_details';
  end if;
  if p_limit_cents is not null and p_limit_cents <= 0 then raise exception 'invalid_limit'; end if;
  if p_expires_on <= p_effective_on then raise exception 'invalid_dates'; end if;
  if p_expires_on <= current_date then raise exception 'already_expired'; end if;
  if (select count(*) from vendor_insurance_certificates where organization_id = p_org and review_status = 'pending') >= 3 then
    raise exception 'too_many_pending';
  end if;
  insert into vendor_insurance_certificates (organization_id, coverage_type, insured_legal_name, insurer_name, policy_number,
    limit_cents, effective_on, expires_on, document_path, document_sha256, submitted_by)
  values (p_org, p_coverage_type, btrim(p_insured_legal_name), btrim(p_insurer_name), btrim(p_policy_number),
    p_limit_cents, p_effective_on, p_expires_on, p_document_path, p_sha256, p_actor)
  returning id into v_id;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (p_actor, 'user', p_org, 'vendor_insurance_certificate', v_id, 'submitted',
    jsonb_build_object('coverage_type', p_coverage_type, 'expires_on', p_expires_on));
  return v_id;
end $$;

-- Staff decision. p_decision: 'verify' (pending only), 'reject' (pending only, needs a note),
-- 'revoke' (a verified one, e.g. the policy was cancelled; needs a note).
create or replace function public.review_insurance_certificate(p_id uuid, p_staff uuid, p_decision text, p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  c vendor_insurance_certificates%rowtype;
  v_to text;
begin
  if not exists (select 1 from staff_roles where profile_id = p_staff and role in ('insurance_ops', 'compliance', 'admin', 'super_admin')) then
    raise exception 'not_authorized';
  end if;
  select * into c from vendor_insurance_certificates where id = p_id for update;
  if c.id is null then raise exception 'certificate_not_found'; end if;
  if p_decision in ('reject', 'revoke') and coalesce(btrim(p_note), '') = '' then raise exception 'note_required'; end if;
  if p_decision = 'verify' then
    if c.review_status <> 'pending' then raise exception 'not_pending'; end if;
    if c.expires_on <= current_date then raise exception 'already_expired'; end if;
    v_to := 'verified';
  elsif p_decision = 'reject' then
    if c.review_status <> 'pending' then raise exception 'not_pending'; end if;
    v_to := 'rejected';
  elsif p_decision = 'revoke' then
    if c.review_status <> 'verified' then raise exception 'not_verified'; end if;
    v_to := 'rejected';
  else
    raise exception 'invalid_decision';
  end if;
  update vendor_insurance_certificates
  set review_status = v_to, reviewed_by = p_staff, reviewed_at = now(), review_note = nullif(btrim(p_note), '')
  where id = p_id;
  perform app.refresh_insurance_badge(c.organization_id, p_staff);
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, before_state, after_state)
  values (p_staff, 'staff', c.organization_id, 'vendor_insurance_certificate', p_id, p_decision,
    jsonb_build_object('review_status', c.review_status), jsonb_build_object('review_status', v_to, 'note', p_note));
  return v_to;
end $$;

-- Marks approved certificates past their end date as expired (the badge already lapses by itself).
create or replace function public.expire_insurance_certificates() returns int
language sql security definer set search_path = public as $$
  with x as (
    update vendor_insurance_certificates set review_status = 'expired'
    where review_status = 'verified' and expires_on <= current_date
    returning 1
  ) select count(*)::int from x;
$$;

revoke execute on function app.refresh_insurance_badge(uuid, uuid) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.submit_insurance_certificate(uuid, uuid, text, text, text, text, bigint, date, date, text, text)',
    'public.review_insurance_certificate(uuid, uuid, text, text)',
    'public.expire_insurance_certificates()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
