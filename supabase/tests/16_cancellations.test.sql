-- Cancellations: full refund 48 h+ before pick-up, half after, none once picked up; vendor = full.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
create temp table can_co (k text primary key, v text);
grant all on can_co to authenticated, service_role;
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Kayak', '', 'good', null, null,
    array[v_org || '/kayak.webp'], '{"daily_rate_cents": 5000}', null, 1, true);
  insert into can_co values ('code', r.share_code);
end $$;
reset role;

set role service_role;
do $$
declare
  v_code text := (select v from can_co where k = 'code');
  v_today date := (now() at time zone 'America/Moncton')::date;
  a record; b record; c record; q record; v_vo uuid;
begin
  -- A: booked 10 days ahead, paid $115 (100 + 15 HST). Early cancel = full refund.
  select * into a from public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, v_today + 10, v_today + 12, 1,
    '{}', 10000, 0, 1000, 0, true, 35, 1500, null);
  perform public.confirm_rental_payment(a.order_id, 'pi_can_a', 11500, true);
  select * into q from public.cancellation_quote(a.order_id, 'customer');
  assert q.allowed and q.refund_cents = 11500 and q.rule = 'early_full', format('%s', q);
  begin
    perform public.cancel_paid_order(a.order_id, 'customer', '00000000-0000-0000-0000-00000000c0d2', 5000, 're_x', null, true);
    assert false, 'refund below policy';
  exception when others then assert sqlerrm = 'refund_below_policy', sqlerrm;
  end;
  assert public.cancel_paid_order(a.order_id, 'customer', '00000000-0000-0000-0000-00000000c0d2', 11500, 're_can_a', 'plans changed', true) = 'early_full', 'cancelled';
  assert (select status from orders where id = a.order_id) = 'cancelled', 'order cancelled';
  select id into v_vo from vendor_orders where order_id = a.order_id;
  assert public.vendor_amount_due(v_vo) = 0, 'vendor owed nothing';
  assert (select sum(debit_cents) - sum(credit_cents) from ledger_entries) = 0, 'ledger balanced';
  -- Dates free again: B books the same days, starting tomorrow -> late cancel = half.
  select * into b from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, v_today + 1, v_today + 3, 1,
    '{}', 10000, 0, 1000, 0, true, 35, 1500, null);
  perform public.confirm_rental_payment(b.order_id, 'pi_can_b', 11500, true);
  select * into q from public.cancellation_quote(b.order_id, 'customer');
  assert q.rule = 'late_half' and q.refund_cents = 5750, format('%s', q);
  perform public.cancel_paid_order(b.order_id, 'customer', '00000000-0000-0000-0000-00000000c0d3', q.refund_cents, 're_can_b', null, true);
  select id into v_vo from vendor_orders where order_id = b.order_id;
  -- Vendor keeps half of their 9000 share; HST and commission come back in proportion.
  assert public.vendor_amount_due(v_vo) = 4500, format('vendor keeps half: %s', public.vendor_amount_due(v_vo));
  assert (select sum(debit_cents) - sum(credit_cents) from ledger_entries) = 0, 'ledger balanced';
  assert (select count(*) from reservations r join order_items oi on oi.id = r.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
          where vo.order_id = b.order_id and r.status = 'released') = 1, 'dates freed';

  -- C: picked up (active) -> no self-serve cancel. The vendor can't cancel either.
  select * into c from public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, v_today + 20, v_today + 21, 1,
    '{}', 5000, 0, 500, 0, true);
  perform public.confirm_rental_payment(c.order_id, 'pi_can_c', 5000, true);
  select * into q from public.cancellation_quote(c.order_id, 'vendor');
  assert q.rule = 'vendor_full' and q.refund_cents = 5000, 'vendor = full';
  update rental_bookings rb set status = 'active' from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where rb.order_item_id = oi.id and vo.order_id = c.order_id;
  select * into q from public.cancellation_quote(c.order_id, 'customer');
  assert not q.allowed and q.rule = 'picked_up', 'no cancel after pick-up';
  begin
    perform public.cancel_paid_order(c.order_id, 'vendor', '00000000-0000-0000-0000-00000000c0d1', 5000, 're_c', null, true);
    assert false, 'cancel after pick-up';
  exception when others then assert sqlerrm = 'picked_up', sqlerrm;
  end;
end $$;
reset role;

-- Customers cannot call these directly.
set role authenticated;
do $$ begin
  perform public.cancellation_quote(gen_random_uuid(), 'customer');
  assert false, 'no direct access';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'cancellation invariants passed'
