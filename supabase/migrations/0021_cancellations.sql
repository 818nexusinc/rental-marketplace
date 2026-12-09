-- 0021_cancellations.sql
-- Self-serve cancellation of paid orders (founder decision 2026-12-09):
--   renter cancels a rental 48 h or more before pick-up: full refund;
--   less than 48 h before pick-up: 50% refund (the vendor keeps their share of the other half);
--   once picked up: no self-serve cancellation (staff handle it);
--   vendor cancels: always a full refund;
--   purchases cancelled before pick-up: full refund.
-- The database computes the refund; the app refunds that amount (or more) in Stripe, then
-- records it here. Ledger postings match staff refunds (record_refund).

create or replace function public.cancellation_quote(p_order_id uuid, p_by text)
returns table (allowed boolean, refund_cents int, rule text)
language plpgsql stable security definer set search_path = public as $$
declare
  o record;
  v_paid int;
  v_refunded int;
  v_first_start timestamptz;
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

  if p_by = 'vendor' then
    return query select true, v_paid - v_refunded, 'vendor_full';
  elsif v_first_start is null then
    return query select true, v_paid - v_refunded, 'purchase_full';
  elsif v_first_start - now() >= interval '48 hours' then
    return query select true, v_paid - v_refunded, 'early_full';
  else
    return query select true, greatest(v_paid / 2 - v_refunded, 0), 'late_half';
  end if;
end $$;

-- Records the Stripe refund for a cancellation and cancels the order: dates or units freed,
-- bookings and sales cancelled, pending deposits released. p_refund_cents may be more than
-- the quote (never less).
create or replace function public.cancel_paid_order(
  p_order_id uuid, p_by text, p_actor uuid, p_refund_cents int, p_stripe_refund_id text, p_reason text, p_is_sandbox boolean
) returns text
language plpgsql security definer set search_path = public as $$
declare
  o record;
  q record;
  v_payment record;
  v_refund uuid;
  v_tx uuid;
  v record;
  v_vendor_part int;
  v_left int;
  v_tax_part int;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  select * into q from public.cancellation_quote(p_order_id, p_by);
  if not q.allowed then raise exception '%', q.rule; end if;
  if p_refund_cents < q.refund_cents then raise exception 'refund_below_policy'; end if;
  select * into v_payment from payments where order_id = p_order_id and status = 'succeeded' order by created_at limit 1;

  if p_refund_cents > 0 then
    if p_stripe_refund_id is null then raise exception 'refund_id_required'; end if;
    insert into refunds (payment_id, amount_cents, reason, stripe_refund_id, status, approved_by)
    values (v_payment.id, p_refund_cents, coalesce(nullif(trim(p_reason), ''), 'cancelled by ' || p_by), p_stripe_refund_id, 'succeeded', p_actor)
    returning id into v_refund;

    -- Same split as staff refunds: HST first in proportion, then the vendor's share, rest commission.
    insert into ledger_transactions (description, source_type, source_id, is_sandbox)
    values ('Cancellation refund on order ' || o.order_number, 'refund', v_refund::text, p_is_sandbox) returning id into v_tx;
    insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '1000', p_refund_cents);
    v_left := p_refund_cents;
    if o.tax_cents > 0 then
      v_tax_part := least(v_left, round(p_refund_cents::numeric * o.tax_cents / v_payment.amount_cents)::int);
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
      v_vendor_part := least(v_left, round(p_refund_cents::numeric * (v.gross - v.commission_cents) / v_payment.amount_cents)::int);
      if v_vendor_part > 0 then
        insert into ledger_entries (transaction_id, account_code, organization_id, debit_cents) values (v_tx, '2000', v.organization_id, v_vendor_part);
        v_left := v_left - v_vendor_part;
      end if;
    end loop;
    if v_left > 0 then
      insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '4000', v_left);
    end if;
  end if;

  -- The orders_cancel_sales trigger cancels sale lines and frees their units.
  update orders set status = 'cancelled' where id = p_order_id;
  update reservations r set status = 'released'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where r.order_item_id = oi.id and vo.order_id = p_order_id and r.status in ('held', 'confirmed');
  update rental_bookings rb set status = 'cancelled'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where rb.order_item_id = oi.id and vo.order_id = p_order_id and rb.status = 'confirmed';
  update deposits d set status = 'released'
  from vendor_orders vo where d.vendor_order_id = vo.id and vo.order_id = p_order_id and d.status = 'pending';
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
  values ('order', p_order_id, 'confirmed', 'cancelled', p_actor,
          format('cancelled by %s (%s), refund %s cents%s', p_by, q.rule, p_refund_cents, coalesce(': ' || nullif(trim(p_reason), ''), '')));
  return q.rule;
end $$;

revoke execute on function public.cancellation_quote(uuid, text) from public, anon, authenticated;
grant execute on function public.cancellation_quote(uuid, text) to service_role;
revoke execute on function public.cancel_paid_order(uuid, text, uuid, int, text, text, boolean) from public, anon, authenticated;
grant execute on function public.cancel_paid_order(uuid, text, uuid, int, text, text, boolean) to service_role;
