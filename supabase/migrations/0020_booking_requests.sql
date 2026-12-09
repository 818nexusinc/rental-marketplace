-- 0020_booking_requests.sql
-- "On request" listings: the renter asks, the vendor approves or declines, then the renter pays.
-- A request holds the dates for 24 hours while the vendor decides; approval holds them for
-- another 24 hours while the renter pays. A request or approval that lapses is cancelled and
-- the dates are freed. Payment is the same Stripe Checkout as instant booking, and
-- confirm_rental_payment refuses to confirm a booking the vendor hasn't approved.

drop function if exists public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int, int, text);

create or replace function public.create_rental_order(
  p_customer uuid, p_share_code text, p_start date, p_end date, p_quantity int,
  p_price_snapshot jsonb, p_subtotal_cents int, p_deposit_cents int,
  p_commission_cents int, p_customer_fee_cents int, p_is_sandbox boolean, p_hold_minutes int default 35,
  p_tax_cents int default 0, p_tax_calculation text default null, p_request boolean default false
) returns table (order_id uuid, order_number text, organization_id uuid, stripe_account_id text, total_cents int)
language plpgsql security definer set search_path = public as $$
declare
  v_product record;
  v_commitment tstzrange;
  v_reservation uuid;
  v_order uuid;
  v_number text;
  v_vendor_order uuid;
  v_item uuid;
  v_booking uuid;
  v_total int;
begin
  if p_quantity is null or p_quantity < 1 then raise exception 'invalid_quantity'; end if;
  if p_end <= p_start then raise exception 'invalid_dates'; end if;
  if p_subtotal_cents < 0 or p_commission_cents < 0 or p_customer_fee_cents < 0 or p_deposit_cents < 0
     or coalesce(p_tax_cents, 0) < 0 or p_commission_cents > p_subtotal_cents then raise exception 'invalid_amounts'; end if;

  select p.id as product_id, p.organization_id, o.stripe_account_id, o.payouts_enabled, o.stripe_account_sandbox,
         ro.id as offer_id, ro.booking_mode, ip.id as pool_id, ip.location_id, fl.time_zone
    into v_product
  from products p
  join organizations o on o.id = p.organization_id and o.status = 'active'
  join product_offers ro on ro.product_id = p.id and ro.offer_type = 'rent' and ro.is_active
  join inventory_pools ip on ip.product_id = p.id
  join fulfilment_locations fl on fl.id = ip.location_id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;

  if v_product.product_id is null then raise exception 'listing_unavailable'; end if;
  if not v_product.payouts_enabled or v_product.stripe_account_id is null
     or v_product.stripe_account_sandbox <> p_is_sandbox then raise exception 'vendor_not_payable'; end if;
  -- Instant-book listings take payment now; on-request listings take a request the vendor approves.
  if not p_request and v_product.booking_mode <> 'instant' then raise exception 'request_only'; end if;
  if p_request and v_product.booking_mode <> 'request' then raise exception 'instant_only'; end if;
  if exists (select 1 from organization_members m where m.organization_id = v_product.organization_id and m.profile_id = p_customer)
    then raise exception 'own_listing'; end if;

  -- Same local-day boundaries as listing_availability.
  v_commitment := tstzrange(p_start::timestamp at time zone v_product.time_zone, p_end::timestamp at time zone v_product.time_zone, '[)');
  v_reservation := app.reserve_pool(v_product.pool_id, p_quantity, 'rental', v_commitment, v_commitment,
                                    now() + case when p_request then interval '24 hours' else make_interval(mins => p_hold_minutes) end);

  v_total := p_subtotal_cents + p_customer_fee_cents + coalesce(p_tax_cents, 0);
  insert into orders (customer_profile_id, subtotal_cents, fees_cents, tax_cents, deposit_hold_cents, total_charged_cents, status, is_sandbox, stripe_tax_calculation_id)
  values (p_customer, p_subtotal_cents, p_customer_fee_cents, coalesce(p_tax_cents, 0), p_deposit_cents, v_total, 'pending_payment', p_is_sandbox, p_tax_calculation)
  returning id, orders.order_number into v_order, v_number;

  insert into vendor_orders (order_id, organization_id, location_id, fulfilment_method, commission_cents)
  values (v_order, v_product.organization_id, v_product.location_id, 'pickup', p_commission_cents)
  returning id into v_vendor_order;

  insert into order_items (vendor_order_id, offer_id, offer_type, quantity, price_snapshot, line_subtotal_cents, deposit_cents)
  values (v_vendor_order, v_product.offer_id, 'rent', p_quantity, p_price_snapshot, p_subtotal_cents, p_deposit_cents)
  returning id into v_item;

  update reservations set order_item_id = v_item where id = v_reservation;

  insert into rental_bookings (order_item_id, starts_at, ends_at, status)
  values (v_item, lower(v_commitment), upper(v_commitment), case when p_request then 'requested' else 'pending_payment' end::public.rental_status)
  returning id into v_booking;

  -- No insurance is offered yet: say so explicitly rather than leave it implied.
  insert into protection_records (vendor_order_id, insurance_status, has_security_deposit)
  values (v_vendor_order, 'unavailable', p_deposit_cents > 0);
  if p_deposit_cents > 0 then
    insert into deposits (vendor_order_id, amount_cents, method, status) values (v_vendor_order, p_deposit_cents, 'card_authorization', 'pending');
  end if;

  insert into order_status_history (subject_type, subject_id, to_status, actor_profile_id) values
    ('order', v_order, 'pending_payment', p_customer),
    ('rental_booking', v_booking, case when p_request then 'requested' else 'pending_payment' end, p_customer);

  return query select v_order, v_number, v_product.organization_id, v_product.stripe_account_id, v_total;
end $$;


-- Vendor decision. Approve: the renter has 24 hours to pay. Decline: the dates are freed.
create or replace function public.respond_booking_request(p_booking_id uuid, p_actor uuid, p_approve boolean, p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v record;
begin
  select rb.id, rb.status, vo.order_id, oi.id as item_id into v
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where rb.id = p_booking_id for update of rb;
  if v.id is null then raise exception 'not_found'; end if;
  if v.status <> 'requested' then raise exception 'invalid_transition' using detail = v.status::text; end if;
  if not exists (select 1 from reservations r where r.order_item_id = v.item_id and r.status = 'held' and r.hold_expires_at > now()) then
    perform public.cancel_unpaid_order(v.order_id, 'request expired before the vendor answered');
    return 'expired';
  end if;
  if not p_approve then
    perform public.cancel_unpaid_order(v.order_id, coalesce('declined by the vendor: ' || nullif(trim(p_note), ''), 'declined by the vendor'));
    return 'declined';
  end if;
  update rental_bookings set status = 'pending_payment' where id = v.id;
  update reservations set hold_expires_at = now() + interval '24 hours' where order_item_id = v.item_id and status = 'held';
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
  values ('rental_booking', v.id, 'requested', 'pending_payment', p_actor, coalesce(nullif(trim(p_note), ''), 'approved by the vendor'));
  return 'approved';
end $$;

-- Requests and approvals nobody acted on: cancel them so the order pages tell the truth.
-- Called before showing request lists; safe to call any time.
create or replace function public.expire_booking_requests() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_order uuid;
  v_count int := 0;
begin
  for v_order in
    select distinct vo.order_id
    from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
    join orders o on o.id = vo.order_id
    join reservations r on r.order_item_id = oi.id
    where rb.status in ('requested', 'pending_payment') and o.status = 'pending_payment'
      and (oi.price_snapshot ->> 'request')::boolean is true
      and r.status = 'held' and r.hold_expires_at <= now()
  loop
    if public.cancel_unpaid_order(v_order, 'request or approval expired') then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end $$;

-- Paying an approved request may take more than one Checkout Session (the renter can come back
-- later); the newest one replaces the old, while the order is still unpaid.
create or replace function public.attach_checkout_session(p_order_id uuid, p_session_id text) returns void
language sql security definer set search_path = public as $$
  update orders set stripe_checkout_session_id = p_session_id
  where id = p_order_id and (stripe_checkout_session_id is null or status = 'pending_payment');
$$;

-- Payment must never confirm a booking the vendor hasn't approved.
create or replace function app.refuse_unapproved_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'confirmed' and old.status = 'pending_payment' and exists (
    select 1 from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
    where vo.order_id = new.id and rb.status = 'requested') then
    raise exception 'request_not_approved';
  end if;
  return new;
end $$;
drop trigger if exists orders_refuse_unapproved on public.orders;
create trigger orders_refuse_unapproved before update of status on public.orders
  for each row execute function app.refuse_unapproved_payment();

revoke execute on function public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int, int, text, boolean) from public, anon, authenticated;
grant execute on function public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int, int, text, boolean) to service_role;
revoke execute on function public.respond_booking_request(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.respond_booking_request(uuid, uuid, boolean, text) to service_role;
revoke execute on function public.expire_booking_requests() from public, anon, authenticated;
grant execute on function public.expire_booking_requests() to service_role;
revoke execute on function app.refuse_unapproved_payment() from public, anon, authenticated;
