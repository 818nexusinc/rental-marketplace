-- Store pricing rules, closed days, maintenance buffer and the store's late-cancellation window.
\set ON_ERROR_STOP on
create temp table pr (k text primary key, v text);
grant all on pr to authenticated, service_role, anon;
insert into pr select 'product', p.id::text from products p join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active
  join organizations o on o.id = p.organization_id and o.status = 'active' join inventory_pools ip on ip.product_id = p.id where p.status = 'published' order by p.created_at limit 1;
insert into pr select 'code', share_code from products where id = (select v::uuid from pr where k = 'product');
insert into pr select 'org', organization_id::text from products where id = (select v::uuid from pr where k = 'product');
insert into pr select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from pr where k = 'org') and m.role = 'owner';
insert into pr select 'pool', ip.id::text from inventory_pools ip where ip.product_id = (select v::uuid from pr where k = 'product');

-- Outsiders can't change a store's pricing.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  begin perform public.save_price_rule((select v::uuid from pr where k = 'org'), null, 'Hack', current_date, current_date + 1, 50::smallint, null); assert false, 'outsider';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', (select v from pr where k = 'owner'), false);
do $$ declare v_rule uuid; begin
  perform public.save_store_pricing((select v::uuid from pr where k = 'org'), true, '{7}'::smallint[], '[{"min_qty": 5, "percent": 10}]', 24::smallint);
  begin
    perform public.save_store_pricing((select v::uuid from pr where k = 'org'), true, '{}'::smallint[], '[{"min_qty": 5, "percent": 90}]', 24::smallint);
    assert false, 'discount over 50%';
  exception when check_violation then null; end;
  perform public.set_closed_date((select v::uuid from pr where k = 'org'), current_date + 20, true, 'Holiday');
  v_rule := public.save_price_rule((select v::uuid from pr where k = 'org'), null, 'Summer', current_date, current_date + 60, 20::smallint, null);
  perform public.set_listing_rental_extras((select v::uuid from pr where k = 'product'), 90000, '[{"min_days": 7, "percent": 15}]', 2::smallint, 1500);
end $$;
reset role;

set role anon;
do $$ declare x jsonb; begin
  x := public.listing_pricing_extras((select v from pr where k = 'code'));
  assert (x ->> 'monthly_rate_cents')::int = 90000, x::text;
  assert (x ->> 'buffer_days')::int = 2 and (x ->> 'late_fee_per_day_cents')::int = 1500, x::text;
  assert (x ->> 'skip_closed_days')::boolean and (x ->> 'late_cancel_hours')::int = 24, x::text;
  assert x -> 'closed_dates' ? to_char(current_date + 20, 'YYYY-MM-DD'), 'closed date listed';
  assert jsonb_array_length(x -> 'closed_dates') >= 50, 'Sundays listed';
  assert (x -> 'price_rules' -> 0 ->> 'percent')::int = 20, x::text;
end $$;
reset role;

-- Maintenance buffer: a rental holds the item 2 more days, so a booking starting the day after
-- return doesn't fit when only one unit exists.
update inventory_pools set quantity_on_hand = 1 where id = (select v::uuid from pr where k = 'pool');
do $$ declare r uuid; c tstzrange; begin
  r := app.reserve_pool((select v::uuid from pr where k = 'pool'), 1, 'rental',
         tstzrange('2030-03-01'::timestamptz, '2030-03-04'::timestamptz, '[)'), null, null);
  select commitment into c from reservations where id = r;
  assert upper(c) = '2030-03-06'::timestamptz, c::text;
  assert (select upper(usage_window) from reservations where id = r) = '2030-03-04'::timestamptz, 'usage stays the customer''s dates';
  begin
    perform app.reserve_pool((select v::uuid from pr where k = 'pool'), 1, 'rental', tstzrange('2030-03-05'::timestamptz, '2030-03-07'::timestamptz, '[)'), null, null);
    assert false, 'booked inside buffer';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm; end;
  perform app.reserve_pool((select v::uuid from pr where k = 'pool'), 1, 'rental', tstzrange('2030-03-06'::timestamptz, '2030-03-07'::timestamptz, '[)'), null, null);
  delete from reservations where pool_id = (select v::uuid from pr where k = 'pool') and kind = 'rental' and lower(commitment) between '2030-03-01' and '2030-03-10';
end $$;

do $$ begin
  assert app.bulk_discount_cents((select v::uuid from pr where k = 'org'), 10000, 4) = 0, 'below tier';
  assert app.bulk_discount_cents((select v::uuid from pr where k = 'org'), 10000, 5) = 1000, 'tier reached';
end $$;

select 'pricing and rental rules invariants passed';
