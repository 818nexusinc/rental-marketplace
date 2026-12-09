-- 0016_identity_checks.sql
-- ID checks for renters with Stripe Identity (document + matching selfie). Only outcomes are
-- kept: no document images, numbers or dates of birth. A verified check records the identity
-- document and the address read from it (province and country only), which with a verified
-- phone gives Trust Passport level 3.

create or replace function public.record_identity_check(
  p_profile uuid, p_session_ref text, p_status text, p_evidence jsonb, p_is_sandbox boolean
) returns text language plpgsql security definer set search_path = public as $$
declare
  v_session uuid;
  v_prior text;
begin
  if p_status not in ('processing', 'verified', 'requires_input', 'canceled') then raise exception 'invalid_status'; end if;
  select id, status into v_session, v_prior from verification_sessions
   where provider = 'stripe_identity' and provider_session_ref = p_session_ref for update;
  if v_session is null then
    insert into verification_sessions (profile_id, kind, provider, provider_session_ref, status, is_sandbox)
    values (p_profile, 'identity_document', 'stripe_identity', p_session_ref, 'created', p_is_sandbox)
    returning id, status into v_session, v_prior;
  elsif (select profile_id from verification_sessions where id = v_session) <> p_profile then
    raise exception 'session_profile_mismatch';
  end if;
  if v_prior = 'completed' then return 'already_recorded'; end if;

  update verification_sessions set status = case p_status
      when 'verified' then 'completed' when 'processing' then 'processing'
      when 'canceled' then 'canceled' else 'failed' end
   where id = v_session;

  if p_status = 'verified' then
    if coalesce((p_evidence ->> 'age_over_18')::boolean, false) is false then
      insert into verification_records (session_id, profile_id, kind, outcome, evidence_summary, is_sandbox)
      values (v_session, p_profile, 'identity_document', 'requires_review', p_evidence, p_is_sandbox);
      return 'requires_review';
    end if;
    update verification_records set outcome = 'revoked'
     where profile_id = p_profile and kind in ('identity_document', 'address') and outcome = 'verified' and is_sandbox = p_is_sandbox;
    insert into verification_records (session_id, profile_id, kind, outcome, evidence_summary, expires_at, is_sandbox)
    values (v_session, p_profile, 'identity_document', 'verified', p_evidence, now() + interval '3 years', p_is_sandbox);
    if p_evidence ? 'address_province' then
      insert into verification_records (session_id, profile_id, kind, outcome, evidence_summary, expires_at, is_sandbox)
      values (v_session, p_profile, 'address', 'verified',
              jsonb_build_object('source', 'identity_document', 'province', p_evidence ->> 'address_province', 'country', p_evidence ->> 'address_country'),
              now() + interval '1 year', p_is_sandbox);
    end if;
    return 'verified';
  end if;
  return p_status;
end $$;

-- Verified kinds for checkout rules. In test mode, test-mode checks count too; public badges
-- (trust_badges) still never show sandbox results.
create or replace function public.customer_verified_kinds(p_profile uuid, p_include_sandbox boolean)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(kind::text), '{}') from (
    select distinct on (kind) kind, outcome, expires_at from verification_records
    where profile_id = p_profile and (is_sandbox = false or p_include_sandbox)
    order by kind, decided_at desc
  ) latest where outcome = 'verified' and (expires_at is null or expires_at > now());
$$;

revoke execute on function public.record_identity_check(uuid, text, text, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.customer_verified_kinds(uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_identity_check(uuid, text, text, jsonb, boolean) to service_role;
grant execute on function public.customer_verified_kinds(uuid, boolean) to service_role;

-- Founder decision 2026-12-09: 10% commission. Keep the category default in line with the code.
alter table public.categories alter column commission_bps set default 1000;
update public.categories set commission_bps = 1000 where commission_bps = 1200;
