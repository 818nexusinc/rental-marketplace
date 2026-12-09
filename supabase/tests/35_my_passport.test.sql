-- My passport: a customer sees their own summary and stores' ratings of them, nobody else's.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ca7e1', false);
do $$
declare p record; r record;
begin
  select * into p from public.my_passport();
  assert p.customer_name = 'Casey C.', format('name %s', p.customer_name);
  assert p.rating_count = 1 and p.rating_avg = 4, format('rating %s', p);
  assert p.completed_purchases = 1, format('purchases %s', p);
  select * into r from public.my_customer_ratings();
  assert r.rating = 4 and r.note = 'On time, polite.' and r.store_name is not null, format('%s', r);
end $$;

-- Someone with no orders or ratings sees an empty record, not someone else's.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.my_customer_ratings()) = 0, 'no ratings about c0d2';
  assert (select rating_count from public.my_passport()) = 0, 'own count only';
end $$;
reset role;

set role anon;
do $$ begin
  perform public.my_passport();
  assert false, 'anon cannot call';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'my passport invariants passed'
