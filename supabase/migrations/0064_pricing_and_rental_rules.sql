-- 0064_pricing_and_rental_rules.sql
-- Pricing and rental rules stores can set themselves (2026-12-13 feature build):
-- monthly rates, longer-rental discounts, seasonal price changes, closed days (optionally not
-- charged), bulk discounts on purchases, a maintenance buffer after each rental, a late-return fee
-- and the late-cancellation window. Prices stay deterministic: the app's pricing engine
-- (src/modules/pricing/rental-quote.ts) reads these through listing_pricing_extras and the order
-- keeps a snapshot.

alter table public.product_offers
  add column monthly_rate_cents int check (monthly_rate_cents is null or monthly_rate_cents >= 0),
  add column duration_discounts jsonb not null default '[]'::jsonb,
  add column buffer_days smallint not null default 0 check (buffer_days between 0 and 14);

alter table public.organizations
  add column skip_closed_days boolean not null default false,
  add column closed_weekdays smallint[] not null default '{}',
  add column bulk_discounts jsonb not null default '[]'::jsonb,
  add column late_cancel_hours smallint not null default 48 check (late_cancel_hours between 24 and 72);
-- 0060 uses column grants on organizations: these are public settings.
grant select (skip_closed_days, closed_weekdays, bulk_discounts, late_cancel_hours) on public.organizations to anon, authenticated;

-- [{"min_days": 7, "percent": 10}, ...] / [{"min_qty": 5, "percent": 10}, ...]
create or replace function app.valid_tiers(p jsonb, p_key text) returns boolean language sql immutable as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 6 and not exists (
    select 1 from jsonb_array_elements(p) e
    where jsonb_typeof(e -> p_key) <> 'number' or jsonb_typeof(e -> 'percent') <> 'number'
       or (e ->> p_key)::numeric < 2 or (e ->> p_key)::numeric > 365
       or (e ->> 'percent')::numeric <= 0 or (e ->> 'percent')::numeric > 50)
$$;
alter table public.product_offers add constraint duration_discounts_valid check (app.valid_tiers(duration_discounts, 'min_days'));
alter table public.organizations add constraint bulk_discounts_valid check (app.valid_tiers(bulk_discounts, 'min_qty'));
alter table public.organizations add constraint closed_weekdays_valid check (closed_weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]);

create table public.store_closed_dates (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  closed_on date not null,
  reason text check (length(reason) <= 80),
  primary key (organization_id, closed_on)
);
alter table public.store_closed_dates enable row level security;
create policy closed_dates_members on public.store_closed_dates for select using (app.is_org_member(organization_id));

create table public.store_price_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(name) between 2 and 60),
  starts_on date not null,
  ends_on date not null,
  percent smallint not null check (percent between -50 and 100 and percent <> 0),
  category_slug text references public.categories (slug),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
alter table public.store_price_rules enable row level security;
create policy price_rules_members on public.store_price_rules for select using (app.is_org_member(organization_id));
revoke all on public.store_closed_dates, public.store_price_rules from anon;

-- Everything the pricing engine needs for one listing, for the next ~13 months.
create or replace function public.listing_pricing_extras(p_share_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  with l as (
    select p.id as product_id, p.organization_id, c.slug as category_slug, o.monthly_rate_cents, o.duration_discounts, o.buffer_days,
           o.late_fee_per_day_cents, org.skip_closed_days, org.closed_weekdays, org.bulk_discounts, org.late_cancel_hours
    from products p join organizations org on org.id = p.organization_id join categories c on c.id = p.category_id
    left join product_offers o on o.product_id = p.id and o.offer_type = 'rent' and o.is_active
    where p.share_code = p_share_code and p.status = 'published'
  )
  select jsonb_build_object(
    'monthly_rate_cents', l.monthly_rate_cents,
    'duration_discounts', coalesce(l.duration_discounts, '[]'),
    'buffer_days', coalesce(l.buffer_days, 0),
    'late_fee_per_day_cents', coalesce(l.late_fee_per_day_cents, 0),
    'skip_closed_days', l.skip_closed_days,
    'late_cancel_hours', l.late_cancel_hours,
    'bulk_discounts', l.bulk_discounts,
    'closed_dates', coalesce((
      select jsonb_agg(d order by d) from (
        select closed_on as d from store_closed_dates where organization_id = l.organization_id and closed_on between current_date and current_date + 400
        union
        select g::date from generate_series(current_date, current_date + 400, interval '1 day') g
        where extract(isodow from g)::smallint = any (l.closed_weekdays)
      ) x), '[]'),
    'price_rules', coalesce((
      select jsonb_agg(jsonb_build_object('name', r.name, 'start', r.starts_on, 'end', r.ends_on, 'percent', r.percent) order by r.starts_on)
      from store_price_rules r
      where r.organization_id = l.organization_id and r.is_active and r.ends_on >= current_date
        and (r.category_slug is null or r.category_slug = l.category_slug)), '[]'))
  from l
$$;
grant execute on function public.listing_pricing_extras(text) to anon, authenticated, service_role;

-- Store-wide settings.
create or replace function public.save_store_pricing(p_org uuid, p_skip_closed_days boolean, p_closed_weekdays smallint[],
  p_bulk_discounts jsonb, p_late_cancel_hours smallint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update organizations set skip_closed_days = p_skip_closed_days, closed_weekdays = coalesce(p_closed_weekdays, '{}'),
    bulk_discounts = coalesce(p_bulk_discounts, '[]'), late_cancel_hours = p_late_cancel_hours
  where id = p_org;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'organization', p_org::text, 'pricing_settings_updated',
          jsonb_build_object('skip_closed_days', p_skip_closed_days, 'closed_weekdays', p_closed_weekdays, 'bulk_discounts', p_bulk_discounts, 'late_cancel_hours', p_late_cancel_hours));
end $$;

create or replace function public.set_closed_date(p_org uuid, p_date date, p_closed boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_date < current_date then raise exception 'date_in_past'; end if;
  if p_closed then
    insert into store_closed_dates (organization_id, closed_on, reason) values (p_org, p_date, nullif(trim(p_reason), ''))
    on conflict (organization_id, closed_on) do update set reason = excluded.reason;
  else
    delete from store_closed_dates where organization_id = p_org and closed_on = p_date;
  end if;
end $$;

create or replace function public.save_price_rule(p_org uuid, p_id uuid, p_name text, p_starts date, p_ends date, p_percent smallint, p_category text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_id is null then
    insert into store_price_rules (organization_id, name, starts_on, ends_on, percent, category_slug)
    values (p_org, trim(p_name), p_starts, p_ends, p_percent, nullif(p_category, '')) returning id into v;
  else
    update store_price_rules set name = trim(p_name), starts_on = p_starts, ends_on = p_ends, percent = p_percent, category_slug = nullif(p_category, '')
    where id = p_id and organization_id = p_org returning id into v;
    if v is null then raise exception 'not_found'; end if;
  end if;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'store_price_rule', v::text, 'price_rule_saved', jsonb_build_object('percent', p_percent, 'starts', p_starts, 'ends', p_ends));
  return v;
end $$;

create or replace function public.delete_price_rule(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  delete from store_price_rules where id = p_id and organization_id = p_org;
end $$;

-- Listing-level rental extras, saved alongside the main listing form.
create or replace function public.set_listing_rental_extras(p_product uuid, p_monthly_cents int, p_duration_discounts jsonb,
  p_buffer_days smallint, p_late_fee_cents int)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organization_id into v_org from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update product_offers set monthly_rate_cents = p_monthly_cents, duration_discounts = coalesce(p_duration_discounts, '[]'),
    buffer_days = coalesce(p_buffer_days, 0), late_fee_per_day_cents = greatest(coalesce(p_late_fee_cents, 0), 0)
  where product_id = p_product and offer_type = 'rent';
end $$;

revoke all on function public.save_store_pricing(uuid, boolean, smallint[], jsonb, smallint), public.set_closed_date(uuid, date, boolean, text),
  public.save_price_rule(uuid, uuid, text, date, date, smallint, text), public.delete_price_rule(uuid, uuid),
  public.set_listing_rental_extras(uuid, int, jsonb, smallint, int) from public, anon;
grant execute on function public.save_store_pricing(uuid, boolean, smallint[], jsonb, smallint), public.set_closed_date(uuid, date, boolean, text),
  public.save_price_rule(uuid, uuid, text, date, date, smallint, text), public.delete_price_rule(uuid, uuid),
  public.set_listing_rental_extras(uuid, int, jsonb, smallint, int) to authenticated;

-- Maintenance buffer: a rental also holds the item for the listing's buffer days after return,
-- so the next booking can't start before it's been cleaned and checked. Applied once, where stock
-- is reserved (a reservation that's re-made already includes it).
create or replace function app.reserve_pool(
  p_pool_id uuid, p_quantity int, p_kind text, p_commitment tstzrange,
  p_usage tstzrange default null, p_hold_expires_at timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_on_hand int;
  v_peak int;
  v_id uuid;
  v_buffer int;
begin
  select quantity_on_hand into v_on_hand from public.inventory_pools where id = p_pool_id for update;
  if v_on_hand is null then
    raise exception 'pool % not found', p_pool_id;
  end if;

  if p_kind = 'rental' and (p_usage is null or upper(p_usage) = upper(p_commitment)) then
    select coalesce(o.buffer_days, 0) into v_buffer from public.inventory_pools ip
    join public.product_offers o on o.product_id = ip.product_id and o.offer_type = 'rent'
    where ip.id = p_pool_id;
    if coalesce(v_buffer, 0) > 0 then
      p_usage := coalesce(p_usage, p_commitment);
      p_commitment := tstzrange(lower(p_commitment), upper(p_commitment) + make_interval(days => v_buffer), '[)');
    end if;
  end if;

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

-- Cancellation refunds (from 0029): the late window is now the store's own (24-72 h, default 48).
-- fee (with its tax), since nothing was delivered.
create or replace function public.cancellation_quote(p_order_id uuid, p_by text)
returns table (allowed boolean, refund_cents int, rule text)
language plpgsql stable security definer set search_path = public as $$
declare
  o record;
  v_paid int;
  v_refunded int;
  v_first_start timestamptz;
  v_delivery int;
begin
  if p_by not in ('customer', 'vendor') then raise exception 'invalid_actor'; end if;
  select * into o from orders where id = p_order_id;
  if o.id is null or o.status <> 'confirmed' then return query select false, 0, 'not_cancellable'; return; end if;
  select p.amount_cents, coalesce((select sum(r.amount_cents) from refunds r where r.payment_id = p.id and r.status = 'succeeded'), 0)
    into v_paid, v_refunded
  from payments p where p.order_id = p_order_id and p.status = 'succeeded' order by p.created_at limit 1;
  if v_paid is null or v_paid = 0 then return query select false, 0, 'not_paid'; return; end if;
  if exists (select 1 from vendor_settlements s join vendor_orders vo on vo.id = s.vendor_order_id where vo.order_id = p_order_id)
     or exists (select 1 from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
                where vo.order_id = p_order_id and rb.status <> 'confirmed')
     or exists (select 1 from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
                where vo.order_id = p_order_id and sf.status <> 'confirmed') then
    return query select false, 0, 'picked_up'; return;
  end if;

  select min(rb.starts_at) into v_first_start
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where vo.order_id = p_order_id;
  -- Delivery fee with its share of the tax.
  select coalesce(sum(vo.delivery_fee_cents), 0) into v_delivery from vendor_orders vo where vo.order_id = p_order_id;
  if v_delivery > 0 and o.total_charged_cents > o.tax_cents then
    v_delivery := least(v_paid, round(v_delivery::numeric * o.total_charged_cents / (o.total_charged_cents - o.tax_cents))::int);
  end if;

  if p_by = 'vendor' then
    return query select true, v_paid - v_refunded, 'vendor_full';
  elsif v_first_start is null then
    return query select true, v_paid - v_refunded, 'purchase_full';
  elsif v_first_start - now() >= make_interval(hours => (select coalesce(max(org.late_cancel_hours), 48) from vendor_orders vo join organizations org on org.id = vo.organization_id where vo.order_id = p_order_id)) then
    return query select true, v_paid - v_refunded, 'early_full';
  else
    return query select true, greatest((v_paid - v_delivery) / 2 + v_delivery - v_refunded, 0), 'late_half';
  end if;
end $$;


-- Bulk discount on a purchase, same rule as src/modules/pricing/bulk.ts: the biggest tier reached.
create or replace function app.bulk_discount_cents(p_org uuid, p_gross int, p_qty int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(round(p_gross * max((e ->> 'percent')::numeric) / 100)::int, 0)
  from organizations o, jsonb_array_elements(o.bulk_discounts) e
  where o.id = p_org and p_qty >= (e ->> 'min_qty')::numeric
$$;

create or replace function public.create_sale_order(
  p_customer uuid, p_share_code text, p_quantity int,
  p_price_snapshot jsonb, p_subtotal_cents int, p_commission_cents int, p_customer_fee_cents int,
  p_is_sandbox boolean, p_hold_minutes int default 35, p_tax_cents int default 0, p_tax_calculation text default null
) returns table (order_id uuid, order_number text, organization_id uuid, stripe_account_id text, total_cents int)
language plpgsql security definer set search_path = public as $$
declare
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
  -- The server prices from the offer (less the store's bulk discount, 0064); refuse anything else.
  if p_subtotal_cents <> v_product.sale_price_cents * p_quantity
       - app.bulk_discount_cents(v_product.organization_id, v_product.sale_price_cents * p_quantity, p_quantity)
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

