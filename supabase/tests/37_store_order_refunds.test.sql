-- Store order refunds: the store sees what the customer got back and what came off its payout.
\set ON_ERROR_STOP on

create temp table sor (k text primary key, v text);
grant all on sor to authenticated;
insert into sor select 'number', o.order_number from transfer_reversals tr
  join vendor_orders vo on vo.id = tr.vendor_order_id join orders o on o.id = vo.order_id where tr.stripe_reversal_id = 'trr_rev_1';
insert into sor values ('org', (select id::text from organizations where handle = 'moncton-tents'));

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare r record;
begin
  select * into r from public.store_order_refunds((select v::uuid from sor where k = 'org'), array[(select v from sor where k = 'number'), 'RM-0000000000']);
  assert r.refunded_cents = 4600 and r.reversed_cents = 3600 and r.last_refund_at is not null, format('%s', r);
  assert (select count(*) from public.store_order_refunds((select v::uuid from sor where k = 'org'), array[(select v from sor where k = 'number'), 'RM-0000000000'])) = 1,
    'only refunded orders';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.store_order_refunds((select v::uuid from sor where k = 'org'), array[(select v from sor where k = 'number')])) = 0, 'not a member';
end $$;
reset role;

\echo 'store order refund invariants passed'
