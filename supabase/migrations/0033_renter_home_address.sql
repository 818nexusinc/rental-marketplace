-- Renter home address (founder rule 2026-12-09: photo ID only when the deposit is over $500;
-- below that, email + phone + address). Until now the "address" step could only come from an ID
-- check, so every renter needed ID. Now a renter can give their home address: it is kept private
-- (only they and staff can read it), and saving it records an "address" verification with
-- source "customer_declared". It is never shown publicly; stores see "address on file".

create table public.customer_home_addresses (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  line1 text not null check (char_length(line1) between 3 and 200),
  line2 text check (char_length(line2) <= 200),
  city text not null check (char_length(city) between 2 and 100),
  province text not null check (province in ('AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT')),
  postal_code text not null check (postal_code ~ '^[A-Z][0-9][A-Z] [0-9][A-Z][0-9]$'),
  country char(2) not null default 'CA' check (country = 'CA'),
  updated_at timestamptz not null default now()
);

alter table public.customer_home_addresses enable row level security;
create policy customer_home_addresses_own on public.customer_home_addresses for select using (profile_id = auth.uid());
create policy customer_home_addresses_staff on public.customer_home_addresses for select
  using (app.has_staff_role('{support,compliance,claims_reviewer,admin,super_admin}'));
revoke all on public.customer_home_addresses from public, anon, authenticated;
grant select on public.customer_home_addresses to authenticated;
grant select, insert, update on public.customer_home_addresses to service_role;

-- "e1a 1b1" / "E1A1B1" -> "E1A 1B1"; null when it isn't a Canadian postal code.
create or replace function app.normalize_postal_code(p text) returns text
language sql immutable as $$
  select case when upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')) ~ '^[ABCEGHJ-NPRSTVXY][0-9][A-Z][0-9][A-Z][0-9]$'
    then substr(upper(regexp_replace(p, '\s', '', 'g')), 1, 3) || ' ' || substr(upper(regexp_replace(p, '\s', '', 'g')), 4, 3) end;
$$;

-- The signed-in person saves (or changes) their home address. Each save records a fresh
-- "address" verification so the latest record always matches the address on file.
create or replace function public.save_home_address(p_line1 text, p_line2 text, p_city text, p_province text, p_postal_code text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_postal text := app.normalize_postal_code(p_postal_code);
  v_prov text := upper(trim(coalesce(p_province, '')));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if char_length(trim(coalesce(p_line1, ''))) < 3 then raise exception 'invalid_line1'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'invalid_city'; end if;
  if v_prov not in ('AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT') then raise exception 'invalid_province'; end if;
  if v_postal is null then raise exception 'invalid_postal_code'; end if;
  insert into customer_home_addresses (profile_id, line1, line2, city, province, postal_code, updated_at)
  values (auth.uid(), left(trim(p_line1), 200), nullif(left(trim(coalesce(p_line2, '')), 200), ''), left(trim(p_city), 100), v_prov, v_postal, now())
  on conflict (profile_id) do update set line1 = excluded.line1, line2 = excluded.line2, city = excluded.city,
    province = excluded.province, postal_code = excluded.postal_code, updated_at = now();
  insert into verification_records (profile_id, kind, outcome, evidence_summary, is_sandbox)
  values (auth.uid(), 'address', 'verified',
          jsonb_build_object('source', 'customer_declared', 'province', v_prov, 'country', 'CA', 'postal_prefix', left(v_postal, 3)), false);
end $$;
revoke execute on function public.save_home_address(text, text, text, text, text) from public, anon;
grant execute on function public.save_home_address(text, text, text, text, text) to authenticated;

-- How a customer's address step was met (for the store's view of the customer): 'document' when it
-- came from an ID check, 'declared' when the customer gave it, null when neither is current.
create or replace function app.address_source(p_profile uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when vr.evidence_summary ->> 'source' = 'customer_declared' then 'declared' else 'document' end
  from verification_records vr
  where vr.profile_id = p_profile and vr.kind = 'address' and vr.outcome = 'verified' and (vr.expires_at is null or vr.expires_at > now())
  order by vr.decided_at desc limit 1;
$$;

-- An ID check replaces earlier ID and ID-derived address records, but keeps the address the
-- customer gave (an ID only tells us the province).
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
     where profile_id = p_profile and outcome = 'verified' and is_sandbox = p_is_sandbox
       and (kind = 'identity_document' or (kind = 'address' and coalesce(evidence_summary ->> 'source', '') <> 'customer_declared'));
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

-- Stores see whether the address came from an ID or from the customer.
drop function public.customer_passports(uuid, text[]);
create or replace function public.customer_passports(p_org uuid, p_order_numbers text[])
returns table (order_number text, customer_name text, member_since date, verified_kinds text[], test_kinds text[],
               completed_rentals int, completed_purchases int, late_returns int, problem_returns int, address_source text)
language sql stable security definer set search_path = public as $$
  with mine as (
    select o.order_number, o.customer_profile_id as pid
    from orders o join vendor_orders vo on vo.order_id = o.id
    where vo.organization_id = p_org and o.order_number = any (p_order_numbers)
      and exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid())
  ), latest as (
    select distinct on (vr.profile_id, vr.kind, vr.is_sandbox) vr.profile_id, vr.kind::text as kind, vr.is_sandbox, vr.outcome, vr.expires_at
    from verification_records vr where vr.profile_id in (select pid from mine)
    order by vr.profile_id, vr.kind, vr.is_sandbox, vr.decided_at desc
  ), done as (
    select o.customer_profile_id as pid, rb.status as r_status, rb.returned_at, rb.ends_at, sf.status as s_status
    from orders o
    join vendor_orders vo on vo.order_id = o.id
    join order_items oi on oi.vendor_order_id = vo.id
    left join rental_bookings rb on rb.order_item_id = oi.id
    left join sale_fulfilments sf on sf.order_item_id = oi.id
    where o.customer_profile_id in (select pid from mine) and not o.is_demo
  )
  select m.order_number, app.short_name(p.display_name), p.created_at::date,
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.profile_id = m.pid and not l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.profile_id = m.pid and l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    (select count(*) from done d where d.pid = m.pid and d.r_status in ('returned', 'completed'))::int,
    (select count(*) from done d where d.pid = m.pid and d.s_status = 'completed')::int,
    (select count(*) from done d where d.pid = m.pid and d.returned_at > d.ends_at + interval '1 day')::int,
    (select count(*) from done d where d.pid = m.pid and d.r_status = 'disputed')::int,
    app.address_source(m.pid)
  from mine m join profiles p on p.id = m.pid;
$$;
revoke execute on function public.customer_passports(uuid, text[]) from public, anon;
grant execute on function public.customer_passports(uuid, text[]) to authenticated;
