-- 0070_promotions.sql
-- Marketing tools (2026-12-13 feature build):
-- - Store promo codes (store-funded discounts), checked by the database.
-- - Reward points: earned on completed orders (1 point per dollar). Spending them is OFF until the
--   founder approves (points become a money liability once they can pay for things).
-- - Featured listings: stores ask, staff approve; clicks and views are counted. Pay-per-click
--   prices are recorded but NOTHING is charged (paid features are switched off).
-- - Email text overrides for staff; reminders for carts left behind; "rented together" suggestions.

-- Promo codes -----------------------------------------------------------------------------------
create table public.store_promo_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{3,20}$'),
  percent smallint check (percent between 1 and 50),
  amount_cents int check (amount_cents between 100 and 100000),
  applies_to text not null default 'both' check (applies_to in ('rent', 'sale', 'both')),
  min_subtotal_cents int not null default 0 check (min_subtotal_cents >= 0),
  starts_on date,
  ends_on date,
  max_uses int check (max_uses between 1 and 100000),
  once_per_customer boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((percent is null) <> (amount_cents is null)),
  unique (organization_id, code)
);
create table public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_id uuid not null references public.store_promo_codes (id) on delete cascade,
  order_id uuid not null references public.orders (id),
  customer_profile_id uuid not null references public.profiles (id),
  discount_cents int not null check (discount_cents >= 0),
  created_at timestamptz not null default now(),
  unique (promo_id, order_id)
);
alter table public.store_promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
create policy promo_members on public.store_promo_codes for select using (app.is_org_member(organization_id));
create policy redemptions_members on public.promo_redemptions for select
  using (exists (select 1 from store_promo_codes c where c.id = promo_id and app.is_org_member(c.organization_id)));
revoke all on public.store_promo_codes, public.promo_redemptions from anon;
revoke insert, update, delete on public.store_promo_codes, public.promo_redemptions from authenticated;

-- The discount a code gives on a subtotal (0 if it doesn't apply). Same rule everywhere.
create or replace function app.promo_discount_cents(p_code text, p_org uuid, p_subtotal int, p_customer uuid, p_kind text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((
    select least(p_subtotal, case when c.percent is not null then round(p_subtotal * c.percent / 100.0)::int else c.amount_cents end)
    from store_promo_codes c
    where c.organization_id = p_org and c.code = upper(trim(p_code)) and c.is_active
      and (c.applies_to = 'both' or c.applies_to = p_kind)
      and p_subtotal >= c.min_subtotal_cents
      and (c.starts_on is null or c.starts_on <= current_date) and (c.ends_on is null or c.ends_on >= current_date)
      and (c.max_uses is null or (select count(*) from promo_redemptions r join orders o on o.id = r.order_id
                                  where r.promo_id = c.id and o.status in ('pending_payment', 'confirmed', 'completed')) < c.max_uses)
      and (not c.once_per_customer or not exists (select 1 from promo_redemptions r join orders o on o.id = r.order_id
                                                  where r.promo_id = c.id and r.customer_profile_id = p_customer and o.status in ('pending_payment', 'confirmed', 'completed')))
  ), 0)
$$;

-- For the listing page: does this code work here (and how much off)?
create or replace function public.check_promo(p_share_code text, p_code text, p_subtotal int, p_kind text)
returns int language sql stable security definer set search_path = public as $$
  select app.promo_discount_cents(p_code, p.organization_id, p_subtotal, auth.uid(), p_kind)
  from products p where p.share_code = p_share_code and p.status = 'published'
$$;
grant execute on function public.check_promo(text, text, int, text) to authenticated;

-- Server (checkout): the discount for this customer, the listing's store and a subtotal.
create or replace function public.promo_quote(p_share_code text, p_code text, p_subtotal int, p_customer uuid, p_kind text)
returns table (organization_id uuid, discount_cents int) language sql stable security definer set search_path = public as $$
  select p.organization_id, app.promo_discount_cents(p_code, p.organization_id, p_subtotal, p_customer, p_kind)
  from products p where p.share_code = p_share_code and p.status = 'published'
$$;
revoke all on function public.promo_quote(text, text, int, uuid, text) from public, anon, authenticated;
grant execute on function public.promo_quote(text, text, int, uuid, text) to service_role;

create or replace function public.redeem_promo(p_order uuid, p_org uuid, p_code text, p_customer uuid, p_discount int)
returns void language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from store_promo_codes where organization_id = p_org and code = upper(trim(p_code));
  if v is null then raise exception 'promo_not_found'; end if;
  insert into promo_redemptions (promo_id, order_id, customer_profile_id, discount_cents) values (v, p_order, p_customer, p_discount);
end $$;
revoke all on function public.redeem_promo(uuid, uuid, text, uuid, int) from public, anon, authenticated;
grant execute on function public.redeem_promo(uuid, uuid, text, uuid, int) to service_role;

create or replace function public.save_promo_code(p_org uuid, p_id uuid, p_code text, p_percent smallint, p_amount int, p_applies text,
  p_min int, p_starts date, p_ends date, p_max_uses int, p_once boolean, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_id is null then
    insert into store_promo_codes (organization_id, code, percent, amount_cents, applies_to, min_subtotal_cents, starts_on, ends_on, max_uses, once_per_customer, is_active)
    values (p_org, upper(trim(p_code)), p_percent, p_amount, p_applies, coalesce(p_min, 0), p_starts, p_ends, p_max_uses, p_once, p_active);
  else
    update store_promo_codes set is_active = p_active where id = p_id and organization_id = p_org;
  end if;
end $$;
revoke all on function public.save_promo_code(uuid, uuid, text, smallint, int, text, int, date, date, int, boolean, boolean) from public, anon;
grant execute on function public.save_promo_code(uuid, uuid, text, smallint, int, text, int, date, date, int, boolean, boolean) to authenticated;

-- Purchases: the database prices the order, so the promo is part of its check (replaces 0064).
drop function if exists public.create_sale_order(uuid, text, int, jsonb, int, int, int, boolean, int, int, text);

-- Reward points ---------------------------------------------------------------------------------
create table public.reward_points (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id),
  delta int not null,
  reason text not null check (reason in ('order_completed', 'adjustment', 'redeemed', 'expired')),
  order_id uuid references public.orders (id),
  created_at timestamptz not null default now(),
  unique (order_id, reason)
);
alter table public.reward_points enable row level security;
create policy reward_points_own on public.reward_points for select using (profile_id = auth.uid() or app.has_staff_role('{support,finance,admin,super_admin}'));
revoke all on public.reward_points from anon;
revoke insert, update, delete on public.reward_points from authenticated;
create trigger reward_points_append_only before update or delete on public.reward_points for each row execute function app.forbid_mutation();

-- 1 point per dollar of the order subtotal, once, when an order completes.
create or replace function app.award_points() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' and not new.is_sandbox and new.subtotal_cents >= 100 then
    insert into reward_points (profile_id, delta, reason, order_id) values (new.customer_profile_id, new.subtotal_cents / 100, 'order_completed', new.id)
    on conflict (order_id, reason) do nothing;
  end if;
  return new;
end $$;
create trigger orders_award_points after update of status on public.orders for each row execute function app.award_points();

create or replace function public.my_reward_points() returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(delta), 0)::int from reward_points where profile_id = auth.uid()
$$;
grant execute on function public.my_reward_points() to authenticated;

-- Featured listings -----------------------------------------------------------------------------
create table public.featured_listings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'active', 'ended', 'declined')),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  cpc_cents int not null default 0 check (cpc_cents >= 0),
  budget_cents int not null default 0 check (budget_cents >= 0),
  clicks int not null default 0,
  impressions int not null default 0,
  staff_note text,
  created_at timestamptz not null default now()
);
alter table public.featured_listings enable row level security;
create policy featured_members on public.featured_listings for select using (app.is_org_member(organization_id) or app.has_staff_role('{admin,super_admin}'));
revoke all on public.featured_listings from anon;
revoke insert, update, delete on public.featured_listings from authenticated;

create or replace function public.request_featured(p_product uuid, p_starts date, p_ends date, p_budget int)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid; v uuid;
begin
  select organization_id into v_org from products where id = p_product and status = 'published';
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_starts < current_date or p_ends - p_starts > 60 then raise exception 'invalid_dates'; end if;
  insert into featured_listings (organization_id, product_id, starts_on, ends_on, budget_cents) values (v_org, p_product, p_starts, p_ends, greatest(coalesce(p_budget, 0), 0))
  returning id into v;
  return v;
end $$;

create or replace function public.decide_featured(p_id uuid, p_approve boolean, p_cpc int, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update featured_listings set status = case when p_approve then 'active' else 'declined' end, cpc_cents = greatest(coalesce(p_cpc, 0), 0), staff_note = nullif(trim(p_note), '')
  where id = p_id and status = 'requested';
end $$;

-- Public: what's featured today.
create or replace function public.active_featured(p_limit int default 8)
returns table (id uuid, share_code text) language sql stable security definer set search_path = public as $$
  select f.id, p.share_code from featured_listings f join products p on p.id = f.product_id and p.status = 'published'
  join organizations o on o.id = f.organization_id and o.status = 'active'
  where f.status = 'active' and current_date between f.starts_on and f.ends_on
  order by random() limit least(greatest(p_limit, 1), 24)
$$;
create or replace function public.featured_event(p_ids uuid[], p_click boolean)
returns void language sql security definer set search_path = public as $$
  update featured_listings set clicks = clicks + case when p_click then 1 else 0 end, impressions = impressions + case when p_click then 0 else 1 end
  where id = any (p_ids[1:24]) and status = 'active'
$$;
revoke all on function public.request_featured(uuid, date, date, int), public.decide_featured(uuid, boolean, int, text) from public, anon;
grant execute on function public.request_featured(uuid, date, date, int), public.decide_featured(uuid, boolean, int, text) to authenticated;
grant execute on function public.active_featured(int) to anon, authenticated, service_role;
revoke all on function public.featured_event(uuid[], boolean) from public, anon, authenticated;
grant execute on function public.featured_event(uuid[], boolean) to service_role;

-- Email text overrides --------------------------------------------------------------------------
create table public.email_template_overrides (
  template text primary key check (template ~ '^[a-z_]{3,60}$'),
  subject_en text check (length(subject_en) <= 120),
  subject_fr text check (length(subject_fr) <= 120),
  intro_en text check (length(intro_en) <= 600),
  intro_fr text check (length(intro_fr) <= 600),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
alter table public.email_template_overrides enable row level security;
create policy email_overrides_staff on public.email_template_overrides for select using (app.has_staff_role('{admin,super_admin}'));
revoke all on public.email_template_overrides from anon;
revoke insert, update, delete on public.email_template_overrides from authenticated;
create or replace function public.save_email_override(p_template text, p_subject_en text, p_subject_fr text, p_intro_en text, p_intro_fr text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  insert into email_template_overrides (template, subject_en, subject_fr, intro_en, intro_fr, updated_by)
  values (p_template, nullif(trim(p_subject_en), ''), nullif(trim(p_subject_fr), ''), nullif(trim(p_intro_en), ''), nullif(trim(p_intro_fr), ''), auth.uid())
  on conflict (template) do update set subject_en = excluded.subject_en, subject_fr = excluded.subject_fr, intro_en = excluded.intro_en,
    intro_fr = excluded.intro_fr, updated_by = excluded.updated_by, updated_at = now();
end $$;
revoke all on function public.save_email_override(text, text, text, text, text) from public, anon;
grant execute on function public.save_email_override(text, text, text, text, text) to authenticated;

-- Cart reminders --------------------------------------------------------------------------------
alter table public.carts add column reminded_at timestamptz;
-- Carts with items untouched for a day, not reminded yet (one reminder per cart, ever).
create or replace function public.carts_to_remind()
returns table (cart_id uuid, profile_id uuid, items int) language plpgsql security definer set search_path = public as $$
begin
  return query
  update carts c set reminded_at = now()
  where c.reminded_at is null and c.status = 'open' and c.updated_at < now() - interval '24 hours' and c.updated_at > now() - interval '7 days'
    and exists (select 1 from cart_items i where i.cart_id = c.id)
  returning c.id, c.profile_id, (select count(*)::int from cart_items i where i.cart_id = c.id);
end $$;
revoke all on function public.carts_to_remind() from public, anon, authenticated;
grant execute on function public.carts_to_remind() to service_role;

-- Rented together -------------------------------------------------------------------------------
-- Listings people also ordered (same customer, within 60 days), then the same store's other items.
create or replace function public.related_listings(p_share_code text, p_limit int default 6)
returns setof text language sql stable security definer set search_path = public as $$
  with me as (select p.id, p.organization_id, p.category_id from products p where p.share_code = p_share_code and p.status = 'published'),
  my_orders as (
    select o.customer_profile_id, o.created_at from orders o join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
    join product_offers po on po.id = oi.offer_id join me on me.id = po.product_id
    where o.status in ('confirmed', 'completed') limit 500
  ),
  together as (
    select p.share_code, count(*) as n from my_orders m join orders o on o.customer_profile_id = m.customer_profile_id
      and abs(extract(epoch from o.created_at - m.created_at)) < 60 * 86400 and o.status in ('confirmed', 'completed')
    join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
    join product_offers po on po.id = oi.offer_id join products p on p.id = po.product_id and p.status = 'published'
    join me on p.id <> me.id group by p.share_code
  ),
  same_store as (
    select p.share_code, 0 as n from products p join me on p.organization_id = me.organization_id and p.id <> me.id where p.status = 'published' limit 20
  )
  select share_code from (select share_code, n, 0 as src from together union all select share_code, n, 1 from same_store) x
  group by share_code order by min(src), max(n) desc limit least(greatest(p_limit, 1), 12)
$$;
grant execute on function public.related_listings(text, int) to anon, authenticated, service_role;

create or replace function public.schema_version() returns int language sql immutable as $$ select 70 $$;

create or replace function public.create_sale_order(
  p_customer uuid, p_share_code text, p_quantity int,
  p_price_snapshot jsonb, p_subtotal_cents int, p_commission_cents int, p_customer_fee_cents int,
  p_is_sandbox boolean, p_hold_minutes int default 35, p_tax_cents int default 0, p_tax_calculation text default null
, p_promo_code text default null) returns table (order_id uuid, order_number text, organization_id uuid, stripe_account_id text, total_cents int)
language plpgsql security definer set search_path = public as $$
declare
  v_gross int;
  v_product record;
  v_reservation uuid;
  v_order uuid;
  v_number text;
  v_vendor_order uuid;
  v_item uuid;
  v_fulfilment uuid;
  v_total int;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 10 then raise exception 'invalid_quantity'; end if;
  if p_subtotal_cents <= 0 or p_commission_cents < 0 or p_customer_fee_cents < 0
     or coalesce(p_tax_cents, 0) < 0 or p_commission_cents > p_subtotal_cents then raise exception 'invalid_amounts'; end if;

  select p.id as product_id, p.organization_id, o.stripe_account_id, o.payouts_enabled, o.stripe_account_sandbox,
         so.id as offer_id, so.sale_price_cents, ip.id as pool_id, ip.location_id
    into v_product
  from products p
  join organizations o on o.id = p.organization_id and o.status = 'active'
  join product_offers so on so.product_id = p.id and so.offer_type = 'sale' and so.is_active
  join inventory_pools ip on ip.product_id = p.id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;

  if v_product.product_id is null then raise exception 'listing_unavailable'; end if;
  if not v_product.payouts_enabled or v_product.stripe_account_id is null
     or v_product.stripe_account_sandbox <> p_is_sandbox then raise exception 'vendor_not_payable'; end if;
  if exists (select 1 from organization_members m where m.organization_id = v_product.organization_id and m.profile_id = p_customer)
    then raise exception 'own_listing'; end if;
  -- The server prices from the offer, less the store's bulk discount (0064) and promo code (0070).
  v_gross := v_product.sale_price_cents * p_quantity - app.bulk_discount_cents(v_product.organization_id, v_product.sale_price_cents * p_quantity, p_quantity);
  if p_subtotal_cents <> v_gross - (case when p_promo_code is null then 0 else app.promo_discount_cents(p_promo_code, v_product.organization_id, v_gross, p_customer, 'sale') end)
    then raise exception 'price_changed'; end if;

  v_reservation := app.reserve_pool(v_product.pool_id, p_quantity, 'sale', tstzrange(now(), 'infinity', '[)'), null,
                                    now() + make_interval(mins => p_hold_minutes));

  v_total := p_subtotal_cents + p_customer_fee_cents + coalesce(p_tax_cents, 0);
  insert into orders (customer_profile_id, subtotal_cents, fees_cents, tax_cents, deposit_hold_cents, total_charged_cents, status, is_sandbox, stripe_tax_calculation_id)
  values (p_customer, p_subtotal_cents, p_customer_fee_cents, coalesce(p_tax_cents, 0), 0, v_total, 'pending_payment', p_is_sandbox, p_tax_calculation)
  returning id, orders.order_number into v_order, v_number;

  insert into vendor_orders (order_id, organization_id, location_id, fulfilment_method, commission_cents)
  values (v_order, v_product.organization_id, v_product.location_id, 'pickup', p_commission_cents)
  returning id into v_vendor_order;

  insert into order_items (vendor_order_id, offer_id, offer_type, quantity, price_snapshot, line_subtotal_cents, deposit_cents)
  values (v_vendor_order, v_product.offer_id, 'sale', p_quantity, p_price_snapshot, p_subtotal_cents, 0)
  returning id into v_item;

  update reservations set order_item_id = v_item where id = v_reservation;

  insert into sale_fulfilments (order_item_id, status) values (v_item, 'pending_payment') returning id into v_fulfilment;

  insert into protection_records (vendor_order_id, insurance_status, has_security_deposit)
  values (v_vendor_order, 'unavailable', false);

  insert into order_status_history (subject_type, subject_id, to_status, actor_profile_id) values
    ('order', v_order, 'pending_payment', p_customer),
    ('sale_fulfilment', v_fulfilment, 'pending_payment', p_customer);

  return query select v_order, v_number, v_product.organization_id, v_product.stripe_account_id, v_total;
end $$;

revoke execute on function public.create_sale_order(uuid, text, int, jsonb, int, int, int, boolean, int, int, text, text) from public, anon, authenticated;
grant execute on function public.create_sale_order(uuid, text, int, jsonb, int, int, int, boolean, int, int, text, text) to service_role;
