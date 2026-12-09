-- Refunds after the store is paid: the store's share is reversed from its transfer, the ledger stays balanced.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
create temp table rev_co (k text primary key, v text);
grant all on rev_co to authenticated, service_role;
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Folding chair', '', 'new', null, null,
    array[v_org || '/chair.webp'], null, '{"sale_price_cents": 4000}', 1, true);
  insert into rev_co values ('code', r.share_code);
end $$;
reset role;

set role service_role;
do $$
declare
  v_code text := (select v from rev_co where k = 'code');
  v_staff uuid := '00000000-0000-0000-0000-00000000c0f1';
  a record; v_sf uuid; v_vo uuid; v_org uuid; v_refund uuid; s record; v_unbalanced int;
begin
  select * into a from public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', v_code, 1, '{"title":"Folding chair"}', 4000, 400, 0, true, 35, 600, 'taxcalc_rev_1');
  assert public.confirm_rental_payment(a.order_id, 'pi_rev_1', 4600, true) = 'confirmed', 'paid';
  select sf.id, vo.id, vo.organization_id into v_sf, v_vo, v_org from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = a.order_id;
  perform public.complete_sale_pickup(v_sf, '00000000-0000-0000-0000-00000000c0d1');
  assert public.record_vendor_transfer(v_vo, 'tr_rev_1', 3600, true), 'store paid';

  -- Without the after-payout flag the old guard still holds.
  begin
    perform public.record_refund(a.order_id, 2300, 'broken leg', 're_rev_0', v_staff, true);
    assert false, 'refund after payout needs the flag';
  exception when others then assert sqlerrm = 'vendor_already_paid', sqlerrm;
  end;

  -- The split: HST 300, store 1800, commission 200; the whole 3600 transfer can still be reversed.
  select * into s from public.refund_split(a.order_id, 2300);
  assert s.vendor_order_id = v_vo and s.vendor_cents = 1800, 'store share ' || s.vendor_cents;
  assert s.stripe_transfer_id = 'tr_rev_1' and s.reversible_cents = 3600, 'reversible ' || s.reversible_cents;

  v_refund := public.record_refund(a.order_id, 2300, 'broken leg', 're_rev_1', v_staff, true, true);
  assert (select status from orders where id = a.order_id) = 'completed', 'a completed order stays completed';
  -- Store now owes its share back.
  assert (select sum(credit_cents - debit_cents) from ledger_entries where account_code = '2000' and organization_id = v_org
          and transaction_id in (select id from ledger_transactions where source_id in ('pi_rev_1', 'tr_rev_1', v_refund::text))) = -1800, 'store owes 1800';

  begin
    perform public.record_transfer_reversal(v_refund, v_vo, 'trr_bad', 1801, true);
    assert false, 'cannot reverse more than the store share of this refund';
  exception when others then assert sqlerrm = 'invalid_amount', sqlerrm;
  end;
  assert public.record_transfer_reversal(v_refund, v_vo, 'trr_rev_1', 1800, true), 'reversal recorded';
  assert not public.record_transfer_reversal(v_refund, v_vo, 'trr_rev_1', 1800, true), 'idempotent';
  assert (select sum(credit_cents - debit_cents) from ledger_entries where account_code = '2000' and organization_id = v_org
          and transaction_id in (select id from ledger_transactions where source_id in ('pi_rev_1', 'tr_rev_1', v_refund::text, 'trr_rev_1'))) = 0, 'store payable cleared';
  assert (select reversible_cents from public.refund_split(a.order_id, 2300)) = 1800, 'half the transfer left';

  -- Every posting is balanced.
  select count(*) into v_unbalanced from (
    select t.id from ledger_transactions t join ledger_entries e on e.transaction_id = t.id
    where t.source_id in ('pi_rev_1', 'tr_rev_1', v_refund::text, 'trr_rev_1')
    group by t.id having sum(e.debit_cents) <> sum(e.credit_cents)) x;
  assert v_unbalanced = 0, 'balanced ledger';

  -- Refund the rest: the store's share of it is 1800, the transfer has exactly 1800 left.
  v_refund := public.record_refund(a.order_id, 2300, 'refund the rest', 're_rev_2', v_staff, true, true);
  begin
    perform public.record_refund(a.order_id, 1, 'too much', 're_rev_3', v_staff, true, true);
    assert false, 'cannot refund more than was paid';
  exception when others then assert sqlerrm = 'invalid_amount', sqlerrm;
  end;
  assert public.record_transfer_reversal(v_refund, v_vo, 'trr_rev_2', 1800, true), 'second reversal';
  assert (select reversible_cents from public.refund_split(a.order_id, 1)) = 0, 'transfer fully reversed';
  assert (select count(*) from transfer_reversals where vendor_order_id = v_vo) = 2, 'two reversals';
end $$;
reset role;

-- Stores read their own reversals; customers and other users can't write or call the functions.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$ begin
  assert (select count(*) from transfer_reversals) = 2, 'store sees its reversals';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from transfer_reversals) = 0, 'customer sees none';
  begin
    perform public.refund_split((select order_id from vendor_orders limit 1), 1);
    assert false, 'service role only';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

\echo 'transfer reversal invariants passed'
