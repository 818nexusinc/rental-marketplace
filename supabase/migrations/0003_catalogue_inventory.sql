-- 0003_catalogue_inventory.sql
-- Addresses (PostGIS), schema-driven categories, products with rent/sale offers, fulfilment
-- locations, serialized assets, pooled stock, and transaction-safe reservations (spec §31-36, §46-47).

-- ---------------------------------------------------------------------------
-- Addresses
-- ---------------------------------------------------------------------------

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid references public.profiles (id) on delete cascade,
  owner_organization_id uuid references public.organizations (id) on delete cascade,
  label text,
  line1 text not null,
  line2 text,
  city text not null,
  province char(2) not null check (province in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  postal_code text not null check (postal_code ~ '^[A-Z][0-9][A-Z] ?[0-9][A-Z][0-9]$'),
  country char(2) not null default 'CA',
  location geography(point, 4326),
  validation_status text not null default 'unvalidated'
    check (validation_status in ('unvalidated', 'validated', 'corrected_by_user', 'unverifiable')),
  validation_provider_ref text,
  is_residential boolean,
  created_at timestamptz not null default now(),
  constraint address_owner check ((owner_profile_id is not null) <> (owner_organization_id is not null))
);
create index addresses_location_idx on public.addresses using gist (location);

-- Immutable copy attached to orders, so later edits never change historical orders.
create table public.address_snapshots (
  id uuid primary key default gen_random_uuid(),
  source_address_id uuid references public.addresses (id) on delete set null,
  data jsonb not null,
  location geography(point, 4326),
  created_at timestamptz not null default now()
);
create trigger address_snapshots_append_only before update or delete on public.address_snapshots
  for each row execute function app.forbid_mutation();

-- ---------------------------------------------------------------------------
-- Categories: attribute schema and rules are data, not code (spec §7).
-- ---------------------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id),
  slug text not null unique,
  name_en text not null,
  name_fr text not null,
  attribute_schema jsonb not null default '{"fields": []}',
  allowed_offer_types text[] not null default '{rent,sale}',
  min_customer_verification_level smallint not null default 1 check (min_customer_verification_level between 0 and 5),
  deposit_required boolean not null default false,
  commission_bps int not null default 1200 check (commission_bps between 0 and 10000),
  is_high_risk boolean not null default false,
  is_enabled boolean not null default true,
  sort_order int not null default 0,
  -- High-risk categories stay disabled until insurance, verification and legal requirements are approved.
  constraint high_risk_disabled_by_default check (not is_high_risk or not is_enabled or min_customer_verification_level >= 3)
);

-- ---------------------------------------------------------------------------
-- Fulfilment locations
-- ---------------------------------------------------------------------------

create table public.fulfilment_locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  address_id uuid not null references public.addresses (id),
  time_zone text not null default 'America/Toronto',
  prep_lead_minutes int not null default 120 check (prep_lead_minutes >= 0),
  turnaround_minutes int not null default 240 check (turnaround_minutes >= 0),  -- cleaning + inspection after return
  offers_pickup boolean not null default true,
  offers_local_delivery boolean not null default false,
  delivery_radius_km numeric(6,1),
  delivery_flat_fee_cents int,
  delivery_per_km_cents int,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index fulfilment_locations_org_idx on public.fulfilment_locations (organization_id);

-- ---------------------------------------------------------------------------
-- Products and offers. One product, many offers (spec §31).
-- ---------------------------------------------------------------------------

create type public.listing_status as enum ('draft', 'pending_review', 'published', 'paused', 'rejected', 'archived');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  category_id uuid not null references public.categories (id),
  title text not null,
  description text not null default '',
  brand text,
  model text,
  condition text not null default 'good' check (condition in ('new', 'like_new', 'good', 'fair', 'refurbished')),
  attributes jsonb not null default '{}',
  photo_paths text[] not null default '{}',
  status public.listing_status not null default 'draft',
  ai_assisted boolean not null default false,
  is_demo boolean not null default false,
  search_tsv tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(brand, '') || ' ' || coalesce(model, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_org_idx on public.products (organization_id);
create index products_category_idx on public.products (category_id) where status = 'published';
create index products_search_idx on public.products using gin (search_tsv);
create trigger products_touch before update on public.products
  for each row execute function app.touch_updated_at();

create type public.offer_type as enum ('rent', 'sale');
create type public.inventory_mode as enum ('serialized', 'pooled');

create table public.product_offers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  offer_type public.offer_type not null,
  inventory_mode public.inventory_mode not null default 'serialized',
  currency char(3) not null default 'CAD',
  -- Sale pricing
  sale_price_cents int check (sale_price_cents >= 0),
  -- Rental pricing (deterministic; see src/modules/pricing)
  daily_rate_cents int check (daily_rate_cents >= 0),
  weekly_rate_cents int check (weekly_rate_cents >= 0),
  min_rental_days int not null default 1 check (min_rental_days >= 1),
  max_rental_days int check (max_rental_days is null or max_rental_days >= min_rental_days),
  cleaning_fee_cents int not null default 0 check (cleaning_fee_cents >= 0),
  deposit_cents int not null default 0 check (deposit_cents >= 0),
  late_fee_per_day_cents int not null default 0 check (late_fee_per_day_cents >= 0),
  booking_mode text not null default 'instant' check (booking_mode in ('instant', 'request')),
  tax_code text not null default 'general',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, offer_type),
  constraint rent_has_rate check (offer_type <> 'rent' or daily_rate_cents is not null),
  constraint sale_has_price check (offer_type <> 'sale' or sale_price_cents is not null)
);

-- Price history snapshots (spec §33: preserve historical pricing).
create table public.offer_price_history (
  id bigint generated always as identity primary key,
  offer_id uuid not null references public.product_offers (id) on delete cascade,
  snapshot jsonb not null,
  changed_by uuid references public.profiles (id),
  changed_at timestamptz not null default now()
);

create or replace function app.record_offer_price() returns trigger
language plpgsql as $$
begin
  insert into public.offer_price_history (offer_id, snapshot, changed_by)
  values (new.id, to_jsonb(new), auth.uid());
  return new;
end $$;
create trigger product_offers_price_history after insert or update on public.product_offers
  for each row execute function app.record_offer_price();

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------

-- Serialized units (one physical item each).
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  location_id uuid not null references public.fulfilment_locations (id),
  serial_number text,
  status text not null default 'available'
    check (status in ('available', 'maintenance', 'damaged', 'quarantined', 'sold', 'retired')),
  usage_mode text not null default 'rental' check (usage_mode in ('rental', 'sale', 'hybrid')),
  created_at timestamptz not null default now()
);
create index assets_product_idx on public.assets (product_id);
-- Duplicate serial numbers within a product are flagged for review rather than blocked
-- (spec §15), so this is a plain index used by the duplicate check, not a unique constraint.
create index assets_serial_idx on public.assets (serial_number) where serial_number is not null;

-- Pooled stock (interchangeable units, e.g. 40 folding chairs, or retail stock).
create table public.inventory_pools (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  location_id uuid not null references public.fulfilment_locations (id),
  quantity_on_hand int not null check (quantity_on_hand >= 0),
  unique (product_id, location_id)
);

-- Every stock change is journaled (spec §35).
create table public.stock_movements (
  id bigint generated always as identity primary key,
  pool_id uuid references public.inventory_pools (id),
  asset_id uuid references public.assets (id),
  quantity_delta int not null,
  reason text not null check (reason in ('received', 'sold', 'returned', 'damaged', 'adjustment', 'transfer_in', 'transfer_out', 'retired')),
  reference_type text,
  reference_id uuid,
  actor_profile_id uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint movement_target check ((pool_id is not null) <> (asset_id is not null))
);
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function app.forbid_mutation();

-- Reservations hold inventory for the full commitment window: prep + rental + turnaround
-- (spec §36, §55). Sales reserve from `now` to infinity so they block every later rental,
-- and a sale can never take a unit with a confirmed future rental (spec §35).
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid references public.assets (id),
  pool_id uuid references public.inventory_pools (id),
  quantity int not null default 1 check (quantity >= 1),
  kind text not null check (kind in ('rental', 'sale', 'maintenance', 'blackout')),
  commitment tstzrange not null,
  usage_window tstzrange,           -- the customer's actual rental dates, inside commitment
  status text not null default 'held' check (status in ('held', 'confirmed', 'released', 'expired', 'fulfilled')),
  hold_expires_at timestamptz,      -- cart holds lapse automatically
  order_item_id uuid,               -- FK added in 0004
  created_at timestamptz not null default now(),
  constraint reservation_target check ((asset_id is not null) <> (pool_id is not null)),
  constraint serialized_quantity_one check (asset_id is null or quantity = 1),
  constraint usage_inside_commitment check (usage_window is null or commitment @> usage_window)
);

-- The core guarantee: no two active reservations of the same serialized asset can overlap.
-- Enforced by Postgres itself, so concurrent checkouts cannot double-book (spec §105 #12, #13).
alter table public.reservations add constraint no_overlapping_asset_reservations
  exclude using gist (asset_id with =, commitment with &&)
  where (asset_id is not null and status in ('held', 'confirmed'));

create index reservations_pool_idx on public.reservations using gist (pool_id, commitment)
  where pool_id is not null and status in ('held', 'confirmed');

-- Pooled stock cannot use an exclusion constraint (several units share a pool), so pooled
-- reservations go through this function, which locks the pool row and checks peak usage.
create or replace function app.reserve_pool(
  p_pool_id uuid, p_quantity int, p_kind text, p_commitment tstzrange,
  p_usage tstzrange default null, p_hold_expires_at timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_on_hand int;
  v_peak int;
  v_id uuid;
begin
  select quantity_on_hand into v_on_hand from public.inventory_pools where id = p_pool_id for update;
  if v_on_hand is null then
    raise exception 'pool % not found', p_pool_id;
  end if;

  -- Peak concurrent quantity over the requested window: check at every reservation start
  -- inside the window plus the window start itself.
  select coalesce(max(used), 0) into v_peak from (
    select pt, (
      select coalesce(sum(r.quantity), 0) from public.reservations r
      where r.pool_id = p_pool_id and r.status in ('held', 'confirmed')
        and (r.hold_expires_at is null or r.hold_expires_at > now())
        and r.commitment @> pt
    ) as used
    from (
      select lower(p_commitment) as pt
      union
      select lower(r.commitment) from public.reservations r
      where r.pool_id = p_pool_id and r.status in ('held', 'confirmed') and r.commitment && p_commitment
        and lower(r.commitment) >= lower(p_commitment)
    ) points
  ) usage;

  if v_peak + p_quantity > v_on_hand then
    raise exception 'insufficient_inventory' using errcode = 'P0001',
      detail = format('requested %s, available %s', p_quantity, v_on_hand - v_peak);
  end if;

  insert into public.reservations (pool_id, quantity, kind, commitment, usage_window, hold_expires_at)
  values (p_pool_id, p_quantity, p_kind, p_commitment, p_usage, p_hold_expires_at)
  returning id into v_id;
  return v_id;
end $$;

-- Expired cart holds are released by a scheduled job; this function does it in one statement.
create or replace function app.release_expired_holds() returns int
language sql security definer set search_path = public as $$
  with released as (
    update public.reservations set status = 'expired'
    where status = 'held' and hold_expires_at is not null and hold_expires_at <= now()
    returning 1
  ) select count(*)::int from released;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.addresses enable row level security;
alter table public.address_snapshots enable row level security;
alter table public.categories enable row level security;
alter table public.fulfilment_locations enable row level security;
alter table public.products enable row level security;
alter table public.product_offers enable row level security;
alter table public.offer_price_history enable row level security;
alter table public.assets enable row level security;
alter table public.inventory_pools enable row level security;
alter table public.stock_movements enable row level security;
alter table public.reservations enable row level security;

-- Private addresses are never publicly readable (spec §46). Public pages show only an
-- approximate area computed server-side.
create policy addresses_owner_all on public.addresses for all
  using (owner_profile_id = auth.uid() or (owner_organization_id is not null and app.is_org_member(owner_organization_id)))
  with check (owner_profile_id = auth.uid() or (owner_organization_id is not null and app.is_org_member(owner_organization_id, '{owner,manager}')));

create policy categories_public_read on public.categories for select using (is_enabled or app.has_staff_role('{admin,super_admin}'));
create policy categories_admin_write on public.categories for all
  using (app.has_staff_role('{admin,super_admin}')) with check (app.has_staff_role('{admin,super_admin}'));

create policy locations_member_all on public.fulfilment_locations for all
  using (app.is_org_member(organization_id)) with check (app.is_org_member(organization_id, '{owner,manager}'));

create policy products_public_read on public.products for select
  using (status = 'published' or app.is_org_member(organization_id) or app.has_staff_role('{support,admin,super_admin}'));
create policy products_member_write on public.products for insert
  with check (app.is_org_member(organization_id, '{owner,manager,staff}'));
create policy products_member_update on public.products for update
  using (app.is_org_member(organization_id, '{owner,manager,staff}'));

create policy offers_public_read on public.product_offers for select
  using (exists (select 1 from public.products p where p.id = product_id
                 and (p.status = 'published' or app.is_org_member(p.organization_id))));
create policy offers_member_write on public.product_offers for all
  using (exists (select 1 from public.products p where p.id = product_id and app.is_org_member(p.organization_id, '{owner,manager}')))
  with check (exists (select 1 from public.products p where p.id = product_id and app.is_org_member(p.organization_id, '{owner,manager}')));

create policy price_history_member_read on public.offer_price_history for select
  using (exists (select 1 from public.product_offers o join public.products p on p.id = o.product_id
                 where o.id = offer_id and app.is_org_member(p.organization_id)));

create policy assets_member_all on public.assets for all
  using (exists (select 1 from public.products p where p.id = product_id and app.is_org_member(p.organization_id)))
  with check (exists (select 1 from public.products p where p.id = product_id and app.is_org_member(p.organization_id, '{owner,manager,warehouse}')));

create policy pools_member_all on public.inventory_pools for all
  using (exists (select 1 from public.products p where p.id = product_id and app.is_org_member(p.organization_id)))
  with check (exists (select 1 from public.products p where p.id = product_id and app.is_org_member(p.organization_id, '{owner,manager,warehouse}')));

create policy movements_member_read on public.stock_movements for select
  using (exists (select 1 from public.inventory_pools ip join public.products p on p.id = ip.product_id
                 where ip.id = pool_id and app.is_org_member(p.organization_id))
      or exists (select 1 from public.assets a join public.products p on p.id = a.product_id
                 where a.id = asset_id and app.is_org_member(p.organization_id)));

-- Reservations are created only through server code (service role) or app.reserve_pool.
create policy reservations_member_read on public.reservations for select
  using (exists (select 1 from public.assets a join public.products p on p.id = a.product_id
                 where a.id = asset_id and app.is_org_member(p.organization_id))
      or exists (select 1 from public.inventory_pools ip join public.products p on p.id = ip.product_id
                 where ip.id = pool_id and app.is_org_member(p.organization_id)));
