-- 0058_shipping_and_insurance_foundation.sql
-- Phase 2 and 3 groundwork that is useful before any provider account exists.
--
-- Shipping (spec §46-52): stores record their standard boxes (packaging profiles) and which
-- items can ship, with measurements, so rates can be requested the day Freightcom is
-- connected. Shipments and their tracking events have a home, but nothing creates a shipment
-- until a ShippingProvider is enabled; the app never shows a rate it didn't get from one.
--
-- Insurance (spec §19-25): a staff-only register of the platform's own (corporate) policies,
-- with coverage, limits and dates, so staff can see what is and isn't covered. Customer-facing
-- insurance stays off: no quote, bind or claim is possible without a licensed provider, and
-- nothing here makes any order "insured".

create table public.packaging_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  length_cm numeric(6,1) not null check (length_cm > 0 and length_cm <= 300),
  width_cm numeric(6,1) not null check (width_cm > 0 and width_cm <= 300),
  height_cm numeric(6,1) not null check (height_cm > 0 and height_cm <= 300),
  empty_weight_kg numeric(6,2) not null default 0 check (empty_weight_kg >= 0 and empty_weight_kg <= 70),
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);
alter table public.packaging_profiles enable row level security;
create policy packaging_profiles_read on public.packaging_profiles for select using (app.is_org_member(organization_id));
create policy packaging_profiles_write on public.packaging_profiles for all
  using (app.is_org_member(organization_id, '{owner,manager,warehouse}')) with check (app.is_org_member(organization_id, '{owner,manager,warehouse}'));
grant select, insert, update, delete on public.packaging_profiles to authenticated;

create table public.product_shipping (
  product_id uuid primary key references public.products (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  can_ship boolean not null default false,
  packaging_profile_id uuid references public.packaging_profiles (id) on delete set null,
  item_weight_kg numeric(6,2) check (item_weight_kg > 0 and item_weight_kg <= 70),
  fragile boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint shippable_needs_measurements check (not can_ship or (packaging_profile_id is not null and item_weight_kg is not null))
);
alter table public.product_shipping enable row level security;
create policy product_shipping_read on public.product_shipping for select using (app.is_org_member(organization_id));
create policy product_shipping_write on public.product_shipping for all
  using (app.is_org_member(organization_id, '{owner,manager,warehouse}'))
  with check (app.is_org_member(organization_id, '{owner,manager,warehouse}')
    and exists (select 1 from products p where p.id = product_id and p.organization_id = product_shipping.organization_id));
grant select, insert, update, delete on public.product_shipping to authenticated;

-- What a store still needs before it can ship (packaging assistant, deterministic).
create or replace function public.store_shipping_readiness(p_org uuid)
returns table (product_id uuid, title text, can_ship boolean, missing text[])
language sql stable security definer set search_path = public as $$
  select p.id, p.title, coalesce(ps.can_ship, false),
    array_remove(array[
      case when ps.packaging_profile_id is null then 'box' end,
      case when ps.item_weight_kg is null then 'weight' end
    ], null)
  from products p left join product_shipping ps on ps.product_id = p.id
  where p.organization_id = p_org and p.status in ('published', 'paused') and app.is_org_member(p_org)
  order by p.title;
$$;
revoke execute on function public.store_shipping_readiness(uuid) from public, anon;
grant execute on function public.store_shipping_readiness(uuid) to authenticated;

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null references public.vendor_orders (id),
  direction text not null check (direction in ('outbound', 'return')),
  provider text not null,
  status text not null default 'draft' check (status in ('draft', 'rated', 'label_purchased', 'in_transit', 'delivered', 'exception', 'cancelled')),
  rate_ref text,
  carrier text,
  service text,
  total_cents int check (total_cents >= 0),
  tracking_number text,
  label_path text,
  is_sandbox boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.shipments enable row level security;
create policy shipments_read on public.shipments for select using (
  exists (select 1 from vendor_orders vo join orders o on o.id = vo.order_id where vo.id = vendor_order_id
          and (o.customer_profile_id = auth.uid() or app.is_org_member(vo.organization_id)))
  or app.has_staff_role('{support,admin,super_admin}'));
grant select on public.shipments to authenticated;
grant select, insert, update on public.shipments to service_role;

create table public.shipment_events (
  id bigint generated always as identity primary key,
  shipment_id uuid not null references public.shipments (id),
  status text not null,
  description text,
  occurred_at timestamptz not null,
  provider_event_id text unique,
  received_at timestamptz not null default now()
);
alter table public.shipment_events enable row level security;
create policy shipment_events_read on public.shipment_events for select
  using (exists (select 1 from shipments s where s.id = shipment_id));
grant select on public.shipment_events to authenticated;
grant select, insert on public.shipment_events to service_role;
create trigger shipment_events_append_only before update or delete on public.shipment_events
  for each row execute function app.forbid_mutation();

-- ---------------------------------------------------------------------------
-- Corporate insurance register (staff only)
-- ---------------------------------------------------------------------------

create table public.corporate_insurance_policies (
  id uuid primary key default gen_random_uuid(),
  insurer text not null check (char_length(insurer) between 2 and 120),
  broker text check (char_length(broker) <= 120),
  policy_number text not null check (char_length(policy_number) between 1 and 80),
  coverage text not null check (coverage in ('commercial_general_liability', 'cyber', 'errors_omissions', 'directors_officers', 'property', 'crime', 'other')),
  description text check (char_length(description) <= 1000),
  limit_per_occurrence_cents bigint check (limit_per_occurrence_cents >= 0),
  aggregate_limit_cents bigint check (aggregate_limit_cents >= 0),
  deductible_cents bigint check (deductible_cents >= 0),
  starts_on date not null,
  ends_on date not null check (ends_on > starts_on),
  covers_platform_users boolean not null default false,
  notes text check (char_length(notes) <= 2000),
  recorded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.corporate_insurance_policies enable row level security;
create policy corporate_policies_staff_read on public.corporate_insurance_policies for select
  using (app.has_staff_role('{insurance_ops,compliance,finance,admin,super_admin}'));
grant select on public.corporate_insurance_policies to authenticated;
grant select, insert, update, delete on public.corporate_insurance_policies to service_role;

create or replace function public.save_corporate_policy(p_staff uuid, p_id uuid, p jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('insurance_ops', 'compliance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  if p_id is null then
    insert into corporate_insurance_policies (insurer, broker, policy_number, coverage, description, limit_per_occurrence_cents, aggregate_limit_cents,
      deductible_cents, starts_on, ends_on, covers_platform_users, notes, recorded_by)
    values (p ->> 'insurer', nullif(p ->> 'broker', ''), p ->> 'policy_number', p ->> 'coverage', nullif(p ->> 'description', ''),
      (p ->> 'limit_per_occurrence_cents')::bigint, (p ->> 'aggregate_limit_cents')::bigint, (p ->> 'deductible_cents')::bigint,
      (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, coalesce((p ->> 'covers_platform_users')::boolean, false), nullif(p ->> 'notes', ''), p_staff)
    returning id into v_id;
  else
    update corporate_insurance_policies set insurer = p ->> 'insurer', broker = nullif(p ->> 'broker', ''), policy_number = p ->> 'policy_number',
      coverage = p ->> 'coverage', description = nullif(p ->> 'description', ''),
      limit_per_occurrence_cents = (p ->> 'limit_per_occurrence_cents')::bigint, aggregate_limit_cents = (p ->> 'aggregate_limit_cents')::bigint,
      deductible_cents = (p ->> 'deductible_cents')::bigint, starts_on = (p ->> 'starts_on')::date, ends_on = (p ->> 'ends_on')::date,
      covers_platform_users = coalesce((p ->> 'covers_platform_users')::boolean, false), notes = nullif(p ->> 'notes', ''), updated_at = now()
    where id = p_id;
    if not found then raise exception 'not_found'; end if;
  end if;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (p_staff, 'staff', 'corporate_insurance_policy', v_id::text, case when p_id is null then 'created' else 'updated' end, p);
  return v_id;
end $$;
revoke execute on function public.save_corporate_policy(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_corporate_policy(uuid, uuid, jsonb) to service_role;
