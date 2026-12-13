-- Listing blocks: members only; a block is a reservation (can't overlap bookings beyond stock,
-- shows as unavailable); cancelling frees the days; offline-booking fields stay private.
\set ON_ERROR_STOP on
create temp table lb (k text primary key, v text);
grant all on lb to authenticated, service_role;
-- A published rental listing with its pool and owner.
insert into lb select 'product', p.id::text from products p join product_offers o on o.product_id = p.id and o.offer_type = 'rent' and o.is_active
  join inventory_pools ip on ip.product_id = p.id where p.status = 'published' order by p.created_at limit 1;
insert into lb select 'code', share_code from products where id = (select v::uuid from lb where k = 'product');
insert into lb select 'org', organization_id::text from products where id = (select v::uuid from lb where k = 'product');
insert into lb select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from lb where k = 'org') and m.role = 'owner';
insert into lb select 'stock', ip.quantity_on_hand::text from inventory_pools ip where ip.product_id = (select v::uuid from lb where k = 'product');
do $$ begin assert (select count(*) from lb) = 5, 'fixtures'; end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  perform public.block_listing_dates((select v::uuid from lb where k = 'product'), '2032-05-01', '2032-05-03', 1, 'maintenance');
  assert false, 'stranger blocks';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', (select v from lb where k = 'owner'), false);
do $$ declare v_id uuid; v_stock int := (select v::int from lb where k = 'stock'); n int; begin
  begin
    perform public.block_listing_dates((select v::uuid from lb where k = 'product'), '2032-05-03', '2032-05-01', 1, 'maintenance');
    assert false, 'reversed dates';
  exception when others then assert sqlerrm = 'invalid_dates', sqlerrm;
  end;
  begin
    perform public.block_listing_dates((select v::uuid from lb where k = 'product'), '2020-01-01', '2020-01-02', 1, 'maintenance');
    assert false, 'past';
  exception when others then assert sqlerrm = 'in_the_past', sqlerrm;
  end;
  begin
    perform public.block_listing_dates((select v::uuid from lb where k = 'product'), '2032-05-01', '2032-05-03', v_stock + 1, 'maintenance');
    assert false, 'more than stock';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm;
  end;
  -- Block every unit for May 1-3: the public calendar shows 0 those days, 1+ on May 4.
  v_id := public.block_listing_dates((select v::uuid from lb where k = 'product'), '2032-05-01', '2032-05-03', v_stock, 'offline_booking', 'Phone booking: J. Doe', 4500, 'Paid cash');
  insert into lb values ('block', v_id::text);
  assert (select available from public.listing_availability((select v from lb where k = 'code'), '2032-05-02', 1)) = 0, 'blocked day';
  assert (select available from public.listing_availability((select v from lb where k = 'code'), '2032-05-04', 1)) = v_stock, 'free day';
  -- A second block on the same days can't fit.
  begin
    perform public.block_listing_dates((select v::uuid from lb where k = 'product'), '2032-05-02', '2032-05-02', 1, 'own_use');
    assert false, 'overlap';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm;
  end;
  select count(*) into n from public.store_calendar((select v::uuid from lb where k = 'org'), '2032-04-28', 14) where block_id = v_id;
  assert n = 1, 'calendar shows block';
end $$;

reset role;

-- Strangers can't read the block (customer name, amount stay private).
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin assert (select count(*) from listing_blocks) = 0, 'rls'; end $$;
select set_config('request.jwt.claim.sub', (select v from lb where k = 'owner'), false);
do $$ begin
  perform public.cancel_listing_block((select v::uuid from lb where k = 'block'));
  assert (select available from public.listing_availability((select v from lb where k = 'code'), '2032-05-02', 1)) = (select v::int from lb where k = 'stock'), 'freed';
  assert (select cancelled_at is not null from listing_blocks where id = (select v::uuid from lb where k = 'block')), 'cancelled';
end $$;
reset role;
select 'listing block invariants passed';
