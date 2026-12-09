-- Store-started refunds: the owner of the order's only store may refund; others may not.
\set ON_ERROR_STOP on

create temp table ssr (k text primary key, v text);
grant all on ssr to authenticated, service_role;
insert into ssr
select 'order', o.id::text from orders o
  join vendor_orders vo on vo.order_id = o.id join organizations org on org.id = vo.organization_id and org.handle = 'moncton-tents'
  join payments p on p.order_id = o.id and p.status = 'succeeded'
 where not exists (select 1 from refunds r where r.payment_id = p.id)
   and not exists (select 1 from vendor_settlements s where s.vendor_order_id = vo.id)
 order by o.created_at limit 1;
insert into ssr select 'number', order_number from orders where id = (select v::uuid from ssr where k = 'order');
insert into ssr values ('org', (select id::text from organizations where handle = 'moncton-tents'));

-- The owner sees what's refundable; the customer and strangers see nothing.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare r record;
begin
  select * into r from public.store_refundable((select v::uuid from ssr where k = 'org'), array[(select v from ssr where k = 'number')]);
  assert r.refundable_cents = r.charged_cents and r.refunded_cents = 0 and not r.store_paid, format('%s', r);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.store_refundable((select v::uuid from ssr where k = 'org'), array[(select v from ssr where k = 'number')])) = 0, 'not the owner';
end $$;
-- Nobody signed in can call record_refund directly.
do $$ begin
  perform public.record_refund((select v::uuid from ssr where k = 'order'), 100, 'x', 're_x', '00000000-0000-0000-0000-00000000c0d1', true);
  assert false, 'authenticated cannot record refunds';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
do $$
declare v_order uuid := (select v::uuid from ssr where k = 'order'); v_id uuid;
begin
  -- Another store's owner can't refund this order.
  begin
    perform public.record_refund(v_order, 100, 'goodwill', 're_store_bad', '00000000-0000-0000-0000-0000000000c1', true);
    assert false, 'other store';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  v_id := public.record_refund(v_order, 500, 'Late pick-up, goodwill', 're_store_1', '00000000-0000-0000-0000-00000000c0d1', true);
  assert (select approved_by_store from refunds where id = v_id) = (select v::uuid from ssr where k = 'org'), 'store recorded';
  assert (select approved_by_store from refunds where stripe_refund_id = 're_rev_1') is null, 'staff refunds have no store';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare r record;
begin
  select * into r from public.store_refundable((select v::uuid from ssr where k = 'org'), array[(select v from ssr where k = 'number')]);
  assert r.refunded_cents = 500 and r.refundable_cents = r.charged_cents - 500, format('%s', r);
end $$;
reset role;

-- Ledger still balances.
do $$ begin
  assert not exists (select 1 from ledger_entries e group by e.transaction_id having sum(coalesce(e.debit_cents, 0)) <> sum(coalesce(e.credit_cents, 0))), 'balanced';
end $$;

\echo 'store-started refund invariants passed'
