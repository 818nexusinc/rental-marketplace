-- Track records: public store counts; customer passports only for the customer's own stores,
-- live and test-mode checks kept apart.
\set ON_ERROR_STOP on

create temp table tr (k text primary key, v text);
grant all on tr to authenticated, service_role, anon;
insert into tr values
  ('org', (select id::text from organizations where handle = 'moncton-tents')),
  ('number', (select order_number from orders where customer_profile_id = '00000000-0000-0000-0000-00000000c0e9' order by created_at limit 1));

insert into verification_records (profile_id, kind, outcome, is_sandbox) values
  ('00000000-0000-0000-0000-00000000c0e9', 'phone', 'verified', true),
  ('00000000-0000-0000-0000-00000000c0e9', 'email', 'verified', false);

set role anon;
do $$
declare r record;
begin
  select * into r from public.store_track_record('moncton-tents');
  assert r.completed_orders >= 1 and r.on_platform_since is not null, format('%s', r);
  assert (select count(*) from public.store_track_record('no-such-store')) = 0, 'unknown store';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.customer_passports((select v::uuid from tr where k = 'org'), array[(select v from tr where k = 'number')])) = 0, 'not a member';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare p record;
begin
  select * into p from public.customer_passports((select v::uuid from tr where k = 'org'), array[(select v from tr where k = 'number'), 'RM-0000000000']);
  assert p.customer_name = 'Robin R.', format('%s', p);
  assert p.completed_purchases >= 1 and p.completed_rentals = 0 and p.late_returns = 0, format('%s', p);
  assert 'email' = any (p.verified_kinds) and not ('phone' = any (p.verified_kinds)), format('live %s', p.verified_kinds);
  assert 'phone' = any (p.test_kinds), format('test %s', p.test_kinds);
  assert (select count(*) from public.customer_passports((select v::uuid from tr where k = 'org'), array[(select v from tr where k = 'number'), 'RM-0000000000'])) = 1, 'unknown order ignored';
end $$;
reset role;

select 'track record invariants passed';
