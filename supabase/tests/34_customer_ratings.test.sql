-- Customer ratings: only the store's team, only after completion, once, append-only;
-- the customer summary shows the average and count; the customer sees ratings about them.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000ca7e1', 'rated@example.test');
update profiles set display_name = 'Casey Customer' where id = '00000000-0000-0000-0000-0000000ca7e1';

create temp table cr (k text primary key, v text);
grant all on cr to authenticated, service_role, anon;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Cooler', '', 'good', null, null,
    array[v_org || '/cooler.webp'], null, '{"sale_price_cents": 0}', 1, true);
  insert into cr values ('code', r.share_code), ('org', v_org);
end $$;
reset role;

set role service_role;
do $$
declare a record;
begin
  select * into a from public.claim_giveaway('00000000-0000-0000-0000-0000000ca7e1', (select v from cr where k = 'code'), '{"title":"Cooler","kind":"giveaway"}');
  insert into cr values ('number', (select order_number from orders where id = a.order_id)),
    ('fulfilment', (select sf.id from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = a.order_id));
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$ begin
  perform public.rate_customer((select v::uuid from cr where k = 'org'), (select v from cr where k = 'number'), 5, '');
  assert false, 'rating before completion';
exception when others then assert sqlerrm = 'not_completed', sqlerrm;
end $$;
reset role;

set role service_role;
do $$ begin
  perform public.complete_sale_pickup((select v::uuid from cr where k = 'fulfilment'), '00000000-0000-0000-0000-00000000c0d1');
end $$;
reset role;

-- Not a member of the store: refused. The customer can't rate themselves.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ca7e1', false);
do $$ begin
  perform public.rate_customer((select v::uuid from cr where k = 'org'), (select v from cr where k = 'number'), 5, '');
  assert false, 'outsider rating';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select v::uuid from cr where k = 'org'); v_no text := (select v from cr where k = 'number'); p record;
begin
  begin
    perform public.rate_customer(v_org, v_no, 6, '');
    assert false, 'rating out of range';
  exception when others then assert sqlerrm = 'invalid_rating', sqlerrm;
  end;
  perform public.rate_customer(v_org, v_no, 4, 'On time, polite.');
  begin
    perform public.rate_customer(v_org, v_no, 1, '');
    assert false, 'second rating';
  exception when others then assert sqlerrm = 'already_rated', sqlerrm;
  end;
  select * into p from public.customer_passports(v_org, array[v_no]);
  assert p.rating_count = 1 and p.rating_avg = 4, format('passport %s', p);
end $$;
reset role;

-- The customer sees the rating about them; nobody edits it.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ca7e1', false);
do $$ begin
  assert (select count(*) from customer_ratings) = 1, 'customer reads ratings about them';
end $$;
reset role;

set role service_role;
do $$ begin
  update customer_ratings set rating = 5;
  assert false, 'ratings are append-only';
exception when others then assert sqlerrm = 'customer_ratings_append_only', sqlerrm;
end $$;
reset role;

\echo 'customer rating invariants passed'
