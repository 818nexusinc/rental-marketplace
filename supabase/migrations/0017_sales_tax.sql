-- 0017_sales_tax.sql
-- HST on rentals (founder decision 2026-12-09: the platform charges GST/HST on every order,
-- calculated by Stripe Tax at the pick-up location; accountant review before live payments).
-- Tax is part of the charge but never revenue: it is credited to 2200 GST/HST payable.

alter table public.orders add column if not exists stripe_tax_calculation_id text;
alter table public.orders add column if not exists stripe_tax_transaction_id text;

drop function if exists public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int);

create or replace function public.create_rental_order(
  p_customer uuid, p_share_code text, p_start date, p_end date, p_quantity int,
  p_price_snapshot jsonb, p_subtotal_cents int, p_deposit_cents int,
  p_commission_cents int, p_customer_fee_cents int, p_is_sandbox boolean, p_hold_minutes int default 35,
  p_tax_cents int default 0, p_tax_calculation text default null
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
  if v_product.booking_mode <> 'instant' then raise exception 'request_only'; end if;
  if exists (select 1 from organization_members m where m.organization_id = v_product.organization_id and m.profile_id = p_customer)
    then raise exception 'own_listing'; end if;

  -- Same local-day boundaries as listing_availability.
  v_commitment := tstzrange(p_start::timestamp at time zone v_product.time_zone, p_end::timestamp at time zone v_product.time_zone, '[)');
  v_reservation := app.reserve_pool(v_product.pool_id, p_quantity, 'rental', v_commitment, v_commitment,
                                    now() + make_interval(mins => p_hold_minutes));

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
  -- HST collected by the platform is owed to the CRA, never revenue.
  if v_order.tax_cents > 0 then
    insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '2200', v_order.tax_cents);
  end if;
  return 'confirmed';
end $$;

create or replace function public.record_refund(
  p_order_id uuid, p_amount_cents int, p_reason text, p_stripe_refund_id text, p_approver uuid, p_is_sandbox boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_payment record;
  v_refunded int;
  v_refund uuid;
  v_tx uuid;
  v record;
  v_vendor_part int;
  v_left int;
  v_tax_part int;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if not exists (select 1 from staff_roles where profile_id = p_approver and role in ('finance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  select * into v_payment from payments where order_id = p_order_id and status = 'succeeded' order by created_at limit 1;
  if v_payment.id is null then raise exception 'no_payment'; end if;
  if exists (select 1 from vendor_settlements s join vendor_orders vo on vo.id = s.vendor_order_id where vo.order_id = p_order_id)
    then raise exception 'vendor_already_paid'; end if;
  select coalesce(sum(amount_cents), 0) into v_refunded from refunds where payment_id = v_payment.id and status = 'succeeded';
  if p_amount_cents < 1 or v_refunded + p_amount_cents > v_payment.amount_cents then raise exception 'invalid_amount'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;

  insert into refunds (payment_id, amount_cents, reason, stripe_refund_id, status, approved_by)
  values (v_payment.id, p_amount_cents, p_reason, p_stripe_refund_id, 'succeeded', p_approver) returning id into v_refund;

  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Refund on order ' || o.order_number, 'refund', v_refund::text, p_is_sandbox) returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '1000', p_amount_cents);
  v_left := p_amount_cents;
  -- HST comes back first in proportion, then the vendor's share; the rest is commission.
  if o.tax_cents > 0 then
    v_tax_part := least(v_left, round(p_amount_cents::numeric * o.tax_cents / v_payment.amount_cents)::int);
    if v_tax_part > 0 then
      insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '2200', v_tax_part);
      v_left := v_left - v_tax_part;
    end if;
  end if;
  for v in
    select vo.organization_id, vo.commission_cents, sum(oi.line_subtotal_cents) as gross
    from vendor_orders vo join order_items oi on oi.vendor_order_id = vo.id
    where vo.order_id = p_order_id group by vo.organization_id, vo.commission_cents
  loop
    v_vendor_part := least(v_left, round(p_amount_cents::numeric * (v.gross - v.commission_cents) / v_payment.amount_cents)::int);
    if v_vendor_part > 0 then
      insert into ledger_entries (transaction_id, account_code, organization_id, debit_cents) values (v_tx, '2000', v.organization_id, v_vendor_part);
      v_left := v_left - v_vendor_part;
    end if;
  end loop;
  if v_left > 0 then
    insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '4000', v_left);
  end if;

  if v_refunded + p_amount_cents = v_payment.amount_cents and o.status in ('confirmed', 'pending_payment') then
    update orders set status = 'cancelled' where id = p_order_id;
    update reservations r set status = 'released'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where r.order_item_id = oi.id and vo.order_id = p_order_id and r.status in ('held', 'confirmed');
    update rental_bookings rb set status = 'cancelled'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where rb.order_item_id = oi.id and vo.order_id = p_order_id and rb.status in ('pending_payment', 'confirmed');
    update deposits d set status = 'released'
    from vendor_orders vo where d.vendor_order_id = vo.id and vo.order_id = p_order_id and d.status = 'pending';
    insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
    values ('order', p_order_id, o.status, 'cancelled', p_approver, 'refunded: ' || p_reason);
  end if;
  return v_refund;
end $$;

create or replace function public.record_tax_transaction(p_order_id uuid, p_tax_transaction text) returns void
language sql security definer set search_path = public as $$
  update orders set stripe_tax_transaction_id = coalesce(stripe_tax_transaction_id, p_tax_transaction) where id = p_order_id;
$$;

revoke execute on function public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int, int, text) from public, anon, authenticated;
grant execute on function public.create_rental_order(uuid, text, date, date, int, jsonb, int, int, int, int, boolean, int, int, text) to service_role;
revoke execute on function public.record_tax_transaction(uuid, text) from public, anon, authenticated;
grant execute on function public.record_tax_transaction(uuid, text) to service_role;
