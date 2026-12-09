-- 0013_rental_checkout.sql
-- Rental checkout: a held booking and a pending order are created together, paid through a
-- Stripe Checkout Session, and confirmed (or released) only by the server once Stripe reports
-- the outcome. All three functions are for the service role only: prices and commission are
-- computed by the deterministic pricing service, never accepted from a browser.

alter table public.orders add column if not exists stripe_checkout_session_id text unique;
alter table public.orders add column if not exists is_sandbox boolean not null default false;

create or replace function public.create_rental_order(
  p_customer uuid, p_share_code text, p_start date, p_end date, p_quantity int,
  p_price_snapshot jsonb, p_subtotal_cents int, p_deposit_cents int,
  p_commission_cents int, p_customer_fee_cents int, p_is_sandbox boolean, p_hold_minutes int default 35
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
     or p_commission_cents > p_subtotal_cents then raise exception 'invalid_amounts'; end if;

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
  if v_product.booking_mode <> 'instant' then raise exception 'request_only'; end if;
  if exists (select 1 from organization_members m where m.organization_id = v_product.organization_id and m.profile_id = p_customer)
    then raise exception 'own_listing'; end if;

  -- Same local-day boundaries as listing_availability.
  v_commitment := tstzrange(p_start::timestamp at time zone v_product.time_zone, p_end::timestamp at time zone v_product.time_zone, '[)');
  v_reservation := app.reserve_pool(v_product.pool_id, p_quantity, 'rental', v_commitment, v_commitment,
                                    now() + make_interval(mins => p_hold_minutes));

  v_total := p_subtotal_cents + p_customer_fee_cents;
  insert into orders (customer_profile_id, subtotal_cents, fees_cents, tax_cents, deposit_hold_cents, total_charged_cents, status, is_sandbox)
  values (p_customer, p_subtotal_cents, p_customer_fee_cents, 0, p_deposit_cents, v_total, 'pending_payment', p_is_sandbox)
  returning id, orders.order_number into v_order, v_number;

  insert into vendor_orders (order_id, organization_id, location_id, fulfilment_method, commission_cents)
  values (v_order, v_product.organization_id, v_product.location_id, 'pickup', p_commission_cents)
  returning id into v_vendor_order;

  insert into order_items (vendor_order_id, offer_id, offer_type, quantity, price_snapshot, line_subtotal_cents, deposit_cents)
  values (v_vendor_order, v_product.offer_id, 'rent', p_quantity, p_price_snapshot, p_subtotal_cents, p_deposit_cents)
  returning id into v_item;

  update reservations set order_item_id = v_item where id = v_reservation;

  insert into rental_bookings (order_item_id, starts_at, ends_at, status)
  values (v_item, lower(v_commitment), upper(v_commitment), 'pending_payment')
  returning id into v_booking;

  -- No insurance is offered yet: say so explicitly rather than leave it implied.
  insert into protection_records (vendor_order_id, insurance_status, has_security_deposit)
  values (v_vendor_order, 'unavailable', p_deposit_cents > 0);
  if p_deposit_cents > 0 then
    insert into deposits (vendor_order_id, amount_cents, method, status) values (v_vendor_order, p_deposit_cents, 'card_authorization', 'pending');
  end if;

  insert into order_status_history (subject_type, subject_id, to_status, actor_profile_id) values
    ('order', v_order, 'pending_payment', p_customer),
    ('rental_booking', v_booking, 'pending_payment', p_customer);

  return query select v_order, v_number, v_product.organization_id, v_product.stripe_account_id, v_total;
end $$;

create or replace function public.attach_checkout_session(p_order_id uuid, p_session_id text) returns void
language sql security definer set search_path = public as $$
  update orders set stripe_checkout_session_id = p_session_id where id = p_order_id and stripe_checkout_session_id is null;
$$;

-- Confirms a paid order exactly once. Returns 'confirmed', 'already_confirmed' or 'needs_refund'.
create or replace function public.confirm_rental_payment(
  p_order_id uuid, p_payment_intent text, p_amount_cents int, p_is_sandbox boolean
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_order record;
  v_res record;
  v_tx uuid;
  v_vendor record;
  v_problem text;
  v_new uuid;
begin
  select * into v_order from orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order_not_found'; end if;
  if v_order.status = 'confirmed' then return 'already_confirmed'; end if;

  if v_order.status <> 'pending_payment' then
    v_problem := 'Payment received for an order that is ' || v_order.status;
  elsif p_amount_cents <> v_order.total_charged_cents then
    v_problem := format('Paid %s cents, order total is %s cents', p_amount_cents, v_order.total_charged_cents);
  elsif v_order.is_sandbox <> p_is_sandbox then
    v_problem := 'Payment mode does not match the order';
  end if;

  if v_problem is null then
    -- Keep every held unit. A hold that lapsed is re-reserved under the pool lock; if someone
    -- else took the dates meanwhile, the order is not confirmed and staff refund it.
    for v_res in
      select r.* from reservations r join order_items oi on oi.id = r.order_item_id
      join vendor_orders vo on vo.id = oi.vendor_order_id
      where vo.order_id = p_order_id and r.status in ('held', 'expired')
    loop
      if v_res.status = 'held' and (v_res.hold_expires_at is null or v_res.hold_expires_at > now()) then
        update reservations set status = 'confirmed', hold_expires_at = null where id = v_res.id;
      else
        update reservations set status = 'expired' where id = v_res.id;
        begin
          v_new := app.reserve_pool(v_res.pool_id, v_res.quantity, v_res.kind, v_res.commitment, v_res.usage_window, null);
          update reservations set status = 'confirmed', order_item_id = v_res.order_item_id where id = v_new;
        exception when sqlstate 'P0001' then
          v_problem := 'Dates were taken after the hold lapsed';
        end;
      end if;
    end loop;
  end if;

  insert into payments (order_id, stripe_payment_intent_id, amount_cents, status, is_sandbox)
  values (p_order_id, p_payment_intent, p_amount_cents, 'succeeded', p_is_sandbox)
  on conflict (stripe_payment_intent_id) do nothing;

  if v_problem is not null then
    insert into exception_items (source, severity, title, related_type, related_id, recommended_action, evidence)
    values ('payments', 'high', v_problem, 'order', p_order_id::text, 'Refund the customer in Stripe and cancel the order',
            jsonb_build_object('payment_intent', p_payment_intent, 'amount_cents', p_amount_cents, 'is_sandbox', p_is_sandbox));
    return 'needs_refund';
  end if;

  update orders set status = 'confirmed' where id = p_order_id;
  update rental_bookings rb set status = 'confirmed'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where rb.order_item_id = oi.id and vo.order_id = p_order_id;
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_kind)
  select 'order', p_order_id, 'pending_payment', 'confirmed', 'stripe'
  union all
  select 'rental_booking', rb.id, 'pending_payment', 'confirmed', 'stripe'
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where vo.order_id = p_order_id;

  -- Money in: the whole charge sits in the Stripe balance; the vendor's share is owed to them
  -- (paid out after the rental), commission and customer fee are platform revenue.
  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Order ' || v_order.order_number || ' paid', 'stripe_payment_intent', p_payment_intent, p_is_sandbox)
  returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '1000', p_amount_cents);
  for v_vendor in
    select vo.organization_id, vo.commission_cents, sum(oi.line_subtotal_cents) as subtotal
    from vendor_orders vo join order_items oi on oi.vendor_order_id = vo.id
    where vo.order_id = p_order_id group by vo.organization_id, vo.commission_cents
  loop
    if v_vendor.subtotal - v_vendor.commission_cents > 0 then
      insert into ledger_entries (transaction_id, account_code, organization_id, credit_cents)
      values (v_tx, '2000', v_vendor.organization_id, v_vendor.subtotal - v_vendor.commission_cents);
    end if;
    if v_vendor.commission_cents > 0 then
      insert into ledger_entries (transaction_id, account_code, organization_id, credit_cents)
      values (v_tx, '4000', v_vendor.organization_id, v_vendor.commission_cents);
    end if;
  end loop;
  if v_order.fees_cents > 0 then
    insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '4000', v_order.fees_cents);
  end if;
  return 'confirmed';
end $$;

-- Checkout abandoned or expired: free the dates and cancel the order. Paid orders are untouched.
create or replace function public.cancel_unpaid_order(p_order_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  select status into v_status from orders where id = p_order_id for update;
  if v_status is distinct from 'pending_payment' then return false; end if;
  update reservations r set status = 'released'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where r.order_item_id = oi.id and vo.order_id = p_order_id and r.status = 'held';
  update orders set status = 'cancelled' where id = p_order_id;
  update rental_bookings rb set status = 'cancelled'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where rb.order_item_id = oi.id and vo.order_id = p_order_id;
  update deposits d set status = 'released'
  from vendor_orders vo where d.vendor_order_id = vo.id and vo.order_id = p_order_id and d.status = 'pending';
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_kind, note)
  values ('order', p_order_id, 'pending_payment', 'cancelled', 'system', p_reason);
  return true;
end $$;

revoke execute on function public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int) from public, anon, authenticated;
revoke execute on function public.attach_checkout_session(uuid, text) from public, anon, authenticated;
revoke execute on function public.confirm_rental_payment(uuid, text, int, boolean) from public, anon, authenticated;
revoke execute on function public.cancel_unpaid_order(uuid, text) from public, anon, authenticated;
grant execute on function public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int) to service_role;
grant execute on function public.attach_checkout_session(uuid, text) to service_role;
grant execute on function public.confirm_rental_payment(uuid, text, int, boolean) to service_role;
grant execute on function public.cancel_unpaid_order(uuid, text) to service_role;
