-- Pick-up, return, deposit records and the vendor transfer (continues from 08_checkout fixtures).
\set ON_ERROR_STOP on

set role service_role;
do $$
declare
  v_order uuid := (select order_id from payments where stripe_payment_intent_id = 'pi_test_1');
  v_booking uuid;
  v_vo uuid;
  v_dep uuid;
  v_vendor uuid := '00000000-0000-0000-0000-00000000c0d1';
begin
  select rb.id, vo.id into v_booking, v_vo from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = v_order;
  select id into v_dep from deposits where vendor_order_id = v_vo;

  perform public.record_payment_details(v_order, 'cus_test', 'pm_test', 'ch_test');
  assert (select stripe_charge_id from orders where id = v_order) = 'ch_test', 'charge kept';

  begin
    perform public.advance_rental_booking(v_booking, 'returned', v_vendor);
    assert false, 'cannot return before pick-up';
  exception when others then assert sqlerrm = 'invalid_transition', sqlerrm;
  end;

  perform public.record_deposit_result(v_dep, 'pi_dep_1', 'authorized', now() + interval '7 days');
  perform public.advance_rental_booking(v_booking, 'active', v_vendor);
  assert (select status from orders where id = v_order) = 'partially_fulfilled', 'order in progress';
  perform public.advance_rental_booking(v_booking, 'returned', v_vendor);
  assert (select returned_at from rental_bookings where id = v_booking) is not null, 'return time';
  perform public.record_deposit_result(v_dep, null, 'released');

  begin
    perform public.record_vendor_transfer(v_vo, 'tr_test_1', 9500, true);
    assert false, 'wrong transfer amount';
  exception when others then assert sqlerrm = 'transfer_amount_mismatch', sqlerrm;
  end;
  assert public.record_vendor_transfer(v_vo, 'tr_test_1', 9000, true), 'transfer recorded';
  assert not public.record_vendor_transfer(v_vo, 'tr_test_1', 9000, true), 'only once';
  -- Vendor payable for this order is back to zero
  assert (select sum(credit_cents) - sum(debit_cents) from ledger_entries where account_code = '2000'
          and transaction_id in (select id from ledger_transactions where source_id in ('pi_test_1', 'tr_test_1'))) = 0, 'payable settled';

  perform public.advance_rental_booking(v_booking, 'completed', v_vendor);
  assert (select status from orders where id = v_order) = 'completed', 'order completed';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.deposits) = 1, 'customer sees own deposit';
  perform public.advance_rental_booking(gen_random_uuid(), 'active', '00000000-0000-0000-0000-00000000c0d2');
  assert false, 'customers cannot advance bookings';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'handover invariants passed'
