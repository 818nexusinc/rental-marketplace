-- Vendor local delivery: the store sets a fee and an area (a radius when addresses are on the map,
-- otherwise a list of towns); the customer picks delivery at checkout and gives an address.
-- The fee is part of the vendor's line (no commission on it: the vendor does the driving) and is
-- refunded in full whenever the order is cancelled before hand-over.

alter table public.fulfilment_locations add column if not exists delivery_cities text[] not null default '{}';
alter table public.fulfilment_locations drop constraint if exists delivery_terms_valid;
alter table public.fulfilment_locations add constraint delivery_terms_valid check (
  (delivery_flat_fee_cents is null or delivery_flat_fee_cents between 0 and 100000)
  and (delivery_per_km_cents is null or delivery_per_km_cents between 0 and 2000)
  and (delivery_radius_km is null or delivery_radius_km between 1 and 300)
  and cardinality(delivery_cities) <= 50
);

-- Town names compared without case, accents or punctuation ("Grand-Sault" = "grand sault").
create or replace function app.town_key(p text) returns text
language sql immutable as $$
  select nullif(regexp_replace(lower(translate(coalesce(p, ''), 'ÀÂÄÉÈÊËÎÏÔÖÙÛÜÇàâäéèêëîïôöùûüç', 'AAAEEEEIIOOUUUCaaaeeeeiioouuuc')), '[^a-z0-9]+', '', 'g'), '');
$$;

-- Owners and managers set their store's delivery terms.
create or replace function public.set_store_delivery(
  p_org uuid, p_offers boolean, p_fee_cents int, p_per_km_cents int, p_radius_km numeric, p_cities text[]
) returns void
language plpgsql security definer set search_path = public as $$
declare v_cities text[];
begin
  if not exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid() and m.role in ('owner', 'manager'))
    then raise exception 'not_authorized'; end if;
  -- One entry per town, however it was typed.
  select coalesce(array_agg(c order by c), '{}') into v_cities from (
    select distinct on (app.town_key(c)) c
    from (select left(trim(x), 60) as c, ord from unnest(coalesce(p_cities, '{}')) with ordinality u(x, ord)) s
    where app.town_key(c) is not null order by app.town_key(c), ord
  ) d;
  if p_offers and (p_fee_cents is null or p_fee_cents < 0) then raise exception 'fee_required'; end if;
  if p_offers and p_radius_km is null and cardinality(v_cities) = 0 then raise exception 'area_required'; end if;
  update fulfilment_locations set
    offers_local_delivery = coalesce(p_offers, false),
    delivery_flat_fee_cents = case when p_offers then p_fee_cents end,
    delivery_per_km_cents = case when p_offers then nullif(p_per_km_cents, 0) end,
    delivery_radius_km = case when p_offers then p_radius_km end,
    delivery_cities = case when p_offers then v_cities else '{}' end
  where organization_id = p_org and is_active;
  if not found then raise exception 'no_location'; end if;
end $$;
revoke execute on function public.set_store_delivery(uuid, boolean, int, int, numeric, text[]) from public, anon;
grant execute on function public.set_store_delivery(uuid, boolean, int, int, numeric, text[]) to authenticated;

-- What a listing's store offers, for the listing page (public, no address details).
create or replace function public.listing_delivery_terms(p_share_code text)
returns table (offers_delivery boolean, fee_cents int, per_km_cents int, radius_km numeric, cities text[], store_city text)
language sql stable security definer set search_path = public as $$
  select fl.offers_local_delivery, fl.delivery_flat_fee_cents, fl.delivery_per_km_cents, fl.delivery_radius_km,
         fl.delivery_cities, a.city
  from products p
  join inventory_pools ip on ip.product_id = p.id
  join fulfilment_locations fl on fl.id = ip.location_id and fl.is_active
  join addresses a on a.id = fl.address_id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;
$$;
grant execute on function public.listing_delivery_terms(text) to anon, authenticated;

-- The fee for delivering a listing to an address, or why it can't be delivered.
-- With both points on the map: within the radius, flat fee + per-km (whole km, rounded up).
-- Otherwise: the town must be the store's own or on its list; flat fee only.
create or replace function public.delivery_quote(p_share_code text, p_city text, p_lat double precision default null, p_lng double precision default null)
returns table (available boolean, fee_cents int, distance_km int, reason text)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  t record;
  v_km int;
begin
  select fl.offers_local_delivery, fl.delivery_flat_fee_cents, fl.delivery_per_km_cents, fl.delivery_radius_km, fl.delivery_cities,
         a.city as store_city, a.location as store_point
    into t
  from products p
  join inventory_pools ip on ip.product_id = p.id
  join fulfilment_locations fl on fl.id = ip.location_id and fl.is_active
  join addresses a on a.id = fl.address_id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;
  if t is null or not coalesce(t.offers_local_delivery, false) or t.delivery_flat_fee_cents is null then
    return query select false, 0, null::int, 'no_delivery'; return;
  end if;
  if t.store_point is not null and p_lat is not null and p_lng is not null and t.delivery_radius_km is not null then
    v_km := greatest(1, ceil(ST_Distance(t.store_point, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography) / 1000.0))::int;
    if v_km > t.delivery_radius_km then return query select false, 0, v_km, 'outside_delivery_area'; return; end if;
    return query select true, t.delivery_flat_fee_cents + coalesce(t.delivery_per_km_cents, 0) * v_km, v_km, null::text; return;
  end if;
  if app.town_key(p_city) is not null and (app.town_key(p_city) = app.town_key(t.store_city)
       or exists (select 1 from unnest(t.delivery_cities) c where app.town_key(c) = app.town_key(p_city))) then
    return query select true, t.delivery_flat_fee_cents, null::int, null::text; return;
  end if;
  return query select false, 0, null::int, 'outside_delivery_area';
end $$;
revoke execute on function public.delivery_quote(text, text, double precision, double precision) from public, anon, authenticated;
grant execute on function public.delivery_quote(text, text, double precision, double precision) to service_role;

-- Turns a just-created unpaid order into a delivery order, before checkout opens. The fee must
-- match a fresh quote and the order's price snapshot (deliveryFeeCents); it is added to the line
-- (so the vendor's share includes it) and to the order total. The app computed the tax on the
-- total with the fee when it created the order.
create or replace function public.attach_delivery(
  p_order_id uuid, p_address jsonb, p_fee_cents int, p_lat double precision default null, p_lng double precision default null
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v record;
  q record;
  v_snapshot uuid;
begin
  select o.status, vo.id as vendor_order_id, vo.fulfilment_method, oi.id as item_id, oi.price_snapshot, oi.offer_type
    into v
  from orders o join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
  where o.id = p_order_id for update of o, vo, oi;
  if v.vendor_order_id is null then raise exception 'order_not_found'; end if;
  if v.status <> 'pending_payment' or v.fulfilment_method <> 'pickup' then raise exception 'not_attachable'; end if;
  if coalesce(trim(p_address ->> 'line1'), '') = '' or coalesce(trim(p_address ->> 'city'), '') = ''
     or coalesce(p_address ->> 'postal_code', '') !~ '^[A-Z][0-9][A-Z] ?[0-9][A-Z][0-9]$' then raise exception 'invalid_address'; end if;
  select * into q from public.delivery_quote(v.price_snapshot ->> 'shareCode', p_address ->> 'city', p_lat, p_lng);
  if not q.available then raise exception '%', q.reason; end if;
  if q.fee_cents <> p_fee_cents or coalesce((v.price_snapshot ->> 'deliveryFeeCents')::int, -1) <> p_fee_cents
    then raise exception 'price_changed'; end if;

  insert into address_snapshots (data, location)
  values (jsonb_build_object('line1', left(trim(p_address ->> 'line1'), 120), 'line2', left(trim(coalesce(p_address ->> 'line2', '')), 120),
                             'city', left(trim(p_address ->> 'city'), 60), 'province', coalesce(p_address ->> 'province', 'NB'),
                             'postal_code', p_address ->> 'postal_code', 'country', 'CA'),
          case when p_lat is not null and p_lng is not null then ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography end)
  returning id into v_snapshot;
  update vendor_orders set fulfilment_method = 'local_delivery', delivery_fee_cents = p_fee_cents, delivery_address_snapshot_id = v_snapshot
  where id = v.vendor_order_id;
  update order_items set line_subtotal_cents = line_subtotal_cents + p_fee_cents where id = v.item_id;
  update orders set subtotal_cents = subtotal_cents + p_fee_cents, total_charged_cents = total_charged_cents + p_fee_cents where id = p_order_id;
end $$;
revoke execute on function public.attach_delivery(uuid, jsonb, int, double precision, double precision) from public, anon, authenticated;
grant execute on function public.attach_delivery(uuid, jsonb, int, double precision, double precision) to service_role;

-- Delivery address for the store and the customer of an order (RLS on snapshots stays closed).
create or replace function public.order_delivery_address(p_order_id uuid)
returns table (line1 text, line2 text, city text, province text, postal_code text, fee_cents int)
language sql stable security definer set search_path = public as $$
  select s.data ->> 'line1', nullif(s.data ->> 'line2', ''), s.data ->> 'city', s.data ->> 'province', s.data ->> 'postal_code', vo.delivery_fee_cents
  from vendor_orders vo join orders o on o.id = vo.order_id join address_snapshots s on s.id = vo.delivery_address_snapshot_id
  where vo.order_id = p_order_id and vo.fulfilment_method = 'local_delivery'
    and (o.customer_profile_id = auth.uid()
         or exists (select 1 from organization_members m where m.organization_id = vo.organization_id and m.profile_id = auth.uid())
         or app.has_staff_role('{support,admin,super_admin,finance}'));
$$;
revoke execute on function public.order_delivery_address(uuid) from public, anon;
grant execute on function public.order_delivery_address(uuid) to authenticated, service_role;

-- Cancellation refunds: a late renter cancellation keeps half of the rental, never the delivery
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
  elsif v_first_start - now() >= interval '48 hours' then
    return query select true, v_paid - v_refunded, 'early_full';
  else
    return query select true, greatest((v_paid - v_delivery) / 2 + v_delivery - v_refunded, 0), 'late_half';
  end if;
end $$;
