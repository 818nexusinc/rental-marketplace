-- Risk rules at checkout (spec §17). The rules themselves live in src/modules/trust/risk.ts
-- (deterministic, versioned); the database supplies the signals, records every assessment, and
-- handles the manual review: a flagged checkout opens a staff case, and staff can approve that
-- customer for that item for 7 days. Staff decisions are recorded; nobody is suspended by a rule.

-- Signals for one customer: account age, recent orders, past late and problem returns.
create or replace function public.customer_risk_signals(p_profile uuid)
returns table (account_age_days int, orders_last_24h int, late_returns int, problem_returns int)
language sql stable security definer set search_path = public as $$
  select
    greatest(0, extract(day from now() - p.created_at))::int,
    (select count(*) from orders o where o.customer_profile_id = p_profile and o.created_at > now() - interval '24 hours' and not o.is_demo)::int,
    (select count(*) from orders o join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
       join rental_bookings rb on rb.order_item_id = oi.id
     where o.customer_profile_id = p_profile and not o.is_demo and rb.returned_at > rb.ends_at + interval '1 day')::int,
    (select count(*) from orders o join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
       join rental_bookings rb on rb.order_item_id = oi.id
     where o.customer_profile_id = p_profile and not o.is_demo and rb.status = 'disputed')::int
  from profiles p where p.id = p_profile;
$$;

create table public.risk_approvals (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  approved_by uuid not null references public.profiles (id),
  case_id uuid references public.exception_items (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index risk_approvals_lookup on public.risk_approvals (profile_id, product_id, expires_at desc);
alter table public.risk_approvals enable row level security;
create policy risk_approvals_staff on public.risk_approvals for select using (app.has_staff_role('{support,compliance,claims_reviewer,admin,super_admin}'));
revoke all on public.risk_approvals from public, anon, authenticated;
grant select on public.risk_approvals to authenticated;
grant select, insert on public.risk_approvals to service_role;

-- Records one assessment (every checkout, whatever the outcome).
create or replace function public.record_risk_assessment(p_profile uuid, p_rules_version text, p_signals jsonb, p_outcome text, p_reasons text[])
returns uuid
language sql security definer set search_path = public as $$
  insert into risk_assessments (subject_type, subject_id, rules_version, signals, outcome, reasons)
  values ('profile', p_profile, p_rules_version, coalesce(p_signals, '{}'), p_outcome, coalesce(p_reasons, '{}'))
  returning id;
$$;

-- Has staff approved this customer for this listing (still valid)?
create or replace function public.risk_approved(p_profile uuid, p_share_code text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from risk_approvals a join products p on p.id = a.product_id
                 where a.profile_id = p_profile and p.share_code = p_share_code and a.expires_at > now());
$$;

-- A flagged checkout: one open case per customer and listing.
create or replace function public.request_risk_review(p_profile uuid, p_share_code text, p_reasons text[], p_signals jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare v_title text := (select title from products where share_code = p_share_code);
begin
  perform public.open_exception_once('risk', 'risk_review', 'medium', 'Checkout needs a check: ' || coalesce(v_title, p_share_code),
    'risk_review', p_profile::text || ':' || p_share_code,
    'Read the reasons and the customer''s history. Approve to let them check out this item for 7 days, or dismiss.',
    jsonb_build_object('profile_id', p_profile, 'share_code', p_share_code, 'reasons', to_jsonb(p_reasons), 'signals', p_signals),
    now() + interval '1 day');
end $$;

-- Staff approve a flagged customer for that listing for 7 days, and the case is resolved.
create or replace function public.approve_risk_review(p_case uuid, p_staff uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare c record; v_product uuid;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('support', 'compliance', 'claims_reviewer', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  select * into c from exception_items where id = p_case and evidence ->> 'kind' = 'risk_review' and status in ('open', 'in_progress');
  if c.id is null then raise exception 'not_found'; end if;
  select id into v_product from products where share_code = c.evidence ->> 'share_code';
  if v_product is null then raise exception 'listing_gone'; end if;
  insert into risk_approvals (profile_id, product_id, approved_by, case_id, expires_at)
  values ((c.evidence ->> 'profile_id')::uuid, v_product, p_staff, p_case, now() + interval '7 days');
  update exception_items set status = 'resolved', resolved_at = now() where id = p_case;
end $$;

revoke execute on function public.customer_risk_signals(uuid) from public, anon, authenticated;
revoke execute on function public.record_risk_assessment(uuid, text, jsonb, text, text[]) from public, anon, authenticated;
revoke execute on function public.risk_approved(uuid, text) from public, anon, authenticated;
revoke execute on function public.request_risk_review(uuid, text, text[], jsonb) from public, anon, authenticated;
revoke execute on function public.approve_risk_review(uuid, uuid) from public, anon, authenticated;
grant execute on function public.customer_risk_signals(uuid) to service_role;
grant execute on function public.record_risk_assessment(uuid, text, jsonb, text, text[]) to service_role;
grant execute on function public.risk_approved(uuid, text) to service_role;
grant execute on function public.request_risk_review(uuid, text, text[], jsonb) to service_role;
grant execute on function public.approve_risk_review(uuid, uuid) to service_role;
