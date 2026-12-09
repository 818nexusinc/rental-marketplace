-- 0018_sales_checkout.sql
-- Buying, not just renting (MVP: pick-up only). A sale holds its units from checkout until the
-- customer picks them up: the reservation runs from now to 'infinity', so no rental can be
-- booked on a unit that is sold, and the vendor can't cut stock below units already sold.
-- At pick-up the reservation is fulfilled, stock goes down and the vendor is paid.
-- Same money rules as rentals: separate charges and transfers, 10% commission from the vendor's
-- share, HST to 2200, everything confirmed only from Stripe's record of the payment.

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
  -- The server prices from the offer; refuse a total that doesn't match it.
  if p_subtotal_cents <> v_product.sale_price_cents * p_quantity then raise exception 'price_changed'; end if;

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

-- Payment confirmation now covers sale lines too (same function name: the app and webhook
-- already call it for every checkout).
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
    -- else took the units meanwhile, the order is not confirmed and staff refund it.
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
          v_new := app.reserve_pool(v_res.pool_id, v_res.quantity, v_res.kind,
            case when v_res.kind = 'sale' then tstzrange(now(), 'infinity', '[)') else v_res.commitment end,
            v_res.usage_window, null);
          update reservations set status = 'confirmed', order_item_id = v_res.order_item_id where id = v_new;
        exception when sqlstate 'P0001' then
          v_problem := case when v_res.kind = 'sale' then 'Item sold out after the hold lapsed' else 'Dates were taken after the hold lapsed' end;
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
  update sale_fulfilments sf set status = 'confirmed'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where sf.order_item_id = oi.id and vo.order_id = p_order_id;
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_kind)
  select 'order', p_order_id, 'pending_payment', 'confirmed', 'stripe'
  union all
  select 'rental_booking', rb.id, 'pending_payment', 'confirmed', 'stripe'
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where vo.order_id = p_order_id
  union all
  select 'sale_fulfilment', sf.id, 'pending_payment', 'confirmed', 'stripe'
  from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where vo.order_id = p_order_id;

  -- Money in: the whole charge sits in the Stripe balance; the vendor's share is owed to them
  -- (paid after pick-up or return), commission and customer fee are platform revenue.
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
  if v_order.tax_cents > 0 then
    insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '2200', v_order.tax_cents);
  end if;
  return 'confirmed';
end $$;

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
  update sale_fulfilments sf set status = 'cancelled'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where sf.order_item_id = oi.id and vo.order_id = p_order_id;
  update deposits d set status = 'released'
  from vendor_orders vo where d.vendor_order_id = vo.id and vo.order_id = p_order_id and d.status = 'pending';
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_kind, note)
  values ('order', p_order_id, 'pending_payment', 'cancelled', 'system', p_reason);
  return true;
end $$;

-- A full refund before pick-up also cancels the sale and frees its units (rentals were already
-- handled in 0017's record_refund; this trigger keeps that function unchanged).
create or replace function app.cancel_sales_with_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update sale_fulfilments sf set status = 'cancelled'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where sf.order_item_id = oi.id and vo.order_id = new.id and sf.status in ('pending_payment', 'confirmed');
    update reservations r set status = 'released'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where r.order_item_id = oi.id and vo.order_id = new.id and r.kind = 'sale' and r.status in ('held', 'confirmed');
  end if;
  return new;
end $$;
drop trigger if exists orders_cancel_sales on public.orders;
create trigger orders_cancel_sales after update of status on public.orders
  for each row execute function app.cancel_sales_with_order();

-- Pick-up. The units leave stock for good (journaled as 'sold'), the reservation is fulfilled
-- and the order completes once nothing else on it is open.
create or replace function public.complete_sale_pickup(p_fulfilment_id uuid, p_actor uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v record;
begin
  select sf.id, sf.status, oi.id as item_id, oi.quantity, vo.order_id
    into v
  from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where sf.id = p_fulfilment_id for update of sf;
  if v.id is null then raise exception 'sale_not_found'; end if;
  if v.status <> 'confirmed' then raise exception 'invalid_transition' using detail = v.status::text || ' -> completed'; end if;

  update sale_fulfilments set status = 'completed' where id = p_fulfilment_id;
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
  values ('sale_fulfilment', p_fulfilment_id, 'confirmed', 'completed', p_actor, coalesce(p_note, 'picked up'));

  -- Stock: lock the pool, take the units off, and close the reservation in the same step.
  update inventory_pools ip set quantity_on_hand = ip.quantity_on_hand - r.quantity
  from reservations r where r.order_item_id = v.item_id and r.status = 'confirmed' and r.kind = 'sale' and ip.id = r.pool_id;
  insert into stock_movements (pool_id, quantity_delta, reason, reference_type, reference_id, actor_profile_id)
  select r.pool_id, -r.quantity, 'sold', 'order_item', v.item_id, p_actor
  from reservations r where r.order_item_id = v.item_id and r.status = 'confirmed' and r.kind = 'sale';
  update reservations set status = 'fulfilled' where order_item_id = v.item_id and status = 'confirmed' and kind = 'sale';

  if not exists (select 1 from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
                 where vo.order_id = v.order_id and rb.status not in ('completed', 'cancelled'))
     and not exists (select 1 from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
                 where vo.order_id = v.order_id and sf.status not in ('completed', 'cancelled')) then
    update orders set status = 'completed' where id = v.order_id;
    insert into order_status_history (subject_type, subject_id, to_status, actor_profile_id) values ('order', v.order_id, 'completed', p_actor);
  else
    update orders set status = 'partially_fulfilled' where id = v.order_id and status = 'confirmed';
  end if;
end $$;

revoke execute on function public.create_sale_order(uuid, text, int, jsonb, int, int, int, boolean, int, int, text) from public, anon, authenticated;
grant execute on function public.create_sale_order(uuid, text, int, jsonb, int, int, int, boolean, int, int, text) to service_role;
revoke execute on function public.complete_sale_pickup(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.complete_sale_pickup(uuid, uuid, text) to service_role;
revoke execute on function app.cancel_sales_with_order() from public, anon, authenticated;

-- Units a customer can buy right now: stock on hand minus the busiest moment from now on
-- (a sale takes the unit for good, so every future rental and sale counts).
create or replace function public.listing_sale_stock(p_share_code text)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  v_pool uuid;
  v_on_hand int;
  v_peak int;
begin
  select ip.id, ip.quantity_on_hand into v_pool, v_on_hand
  from products p
  join product_offers o on o.product_id = p.id and o.offer_type = 'sale' and o.is_active
  join inventory_pools ip on ip.product_id = p.id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;
  if v_pool is null then return 0; end if;

  select coalesce(max(used), 0) into v_peak from (
    select (
      select coalesce(sum(r.quantity), 0) from reservations r
      where r.pool_id = v_pool and r.status in ('held', 'confirmed')
        and (r.hold_expires_at is null or r.hold_expires_at > now())
        and r.commitment @> pt
    ) as used
    from (
      select now() as pt
      union
      select lower(r.commitment) from reservations r
      where r.pool_id = v_pool and r.status in ('held', 'confirmed') and upper(r.commitment) > now()
        and lower(r.commitment) > now()
    ) points
  ) usage;
  return greatest(v_on_hand - v_peak, 0);
end $$;

grant execute on function public.listing_sale_stock(text) to anon, authenticated;
