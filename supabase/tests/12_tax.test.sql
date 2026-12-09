-- HST is charged on top, posted to GST/HST payable, and refunded in proportion.
\set ON_ERROR_STOP on

set role service_role;
do $$
declare
  v_code text := (select p.share_code from products p where p.title = 'Canopy tent');
  v_staff uuid := '00000000-0000-0000-0000-00000000c0f1';
  r record; v_vo uuid;
begin
  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2031-01-05', '2031-01-07', 1, '{}',
    10000, 0, 1000, 0, true, 35, 1500, 'taxcalc_test_1');
  assert r.total_cents = 11500, 'subtotal + 15% HST';
  assert (select tax_cents from orders where id = r.order_id) = 1500, 'tax stored';
  assert public.confirm_rental_payment(r.order_id, 'pi_tax_1', 11500, true) = 'confirmed', 'confirmed';
  assert (select sum(credit_cents) from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
          where t.source_id = 'pi_tax_1' and e.account_code = '2200') = 1500, 'HST payable';
  select id into v_vo from vendor_orders where order_id = r.order_id;
  assert public.vendor_amount_due(v_vo) = 9000, 'vendor share excludes tax';

  -- Refund 2300 (= 20% of the charge): 300 HST, 1800 vendor, 200 commission
  perform public.record_refund(r.order_id, 2300, 'partial', 're_tax_1', v_staff, true);
  assert (select sum(e.debit_cents) from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
          where t.source_type = 'refund' and t.source_id = (select id::text from refunds where stripe_refund_id = 're_tax_1') and e.account_code = '2200') = 300, 'HST refunded in proportion';
  assert public.vendor_amount_due(v_vo) = 7200, 'vendor share reduced';
  perform public.record_tax_transaction(r.order_id, 'tax_txn_1');
  assert (select stripe_tax_transaction_id from orders where id = r.order_id) = 'tax_txn_1', 'tax transaction kept';
end $$;
reset role;

\echo 'tax invariants passed'
