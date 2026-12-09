-- Payout statement: owners see payouts and take-backs; non-members see nothing.
\set ON_ERROR_STOP on

create temp table sps (k text primary key, v text);
grant all on sps to authenticated;
insert into sps select 'number', o.order_number from transfer_reversals tr
  join vendor_orders vo on vo.id = tr.vendor_order_id join orders o on o.id = vo.order_id where tr.stripe_reversal_id = 'trr_rev_1';
insert into sps values ('org', (select id::text from organizations where handle = 'moncton-tents'));

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare
  v_org uuid := (select v::uuid from sps where k = 'org');
  v_no text := (select v from sps where k = 'number');
  r record;
begin
  select * into r from public.store_payout_statement(v_org, current_date - 1, current_date + 1) where order_number = v_no and kind = 'payout';
  assert r.amount_cents > 0 and r.gross_cents >= r.amount_cents and r.stripe_reference is not null, format('payout %s', r);
  assert (select sum(amount_cents) from public.store_payout_statement(v_org, current_date - 1, current_date + 1)
          where order_number = v_no and kind = 'taken_back') = -3600, 'taken back total';
  assert exists (select 1 from public.store_payout_statement(v_org, current_date - 1, current_date + 1)
                 where kind = 'taken_back' and stripe_reference = 'trr_rev_1' and gross_cents is null), 'reversal row';
  assert (select count(*) from public.store_payout_statement(v_org, current_date - 40, current_date - 30)) = 0, 'outside the range';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.store_payout_statement((select v::uuid from sps where k = 'org'), current_date - 1, current_date + 1)) = 0, 'not a member';
end $$;
reset role;

\echo 'store payout statement invariants passed'
