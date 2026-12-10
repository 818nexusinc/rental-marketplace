-- Store details: owners/managers only; NB postal codes; an address change clears the map point.
\set ON_ERROR_STOP on
create temp table sd (k text primary key, v text);
grant all on sd to authenticated;
insert into sd select 'org', fl.organization_id::text from fulfilment_locations fl where fl.is_active limit 1;
insert into sd select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from sd where k = 'org') and m.role = 'owner';
insert into sd select 'addr', fl.address_id::text from fulfilment_locations fl where fl.organization_id = (select v::uuid from sd where k = 'org') and fl.is_active order by fl.created_at limit 1;
update addresses set line1 = '12 Main St', line2 = null, city = 'Moncton', province = 'NB', postal_code = 'E1C 4B6', location = ST_SetSRID(ST_MakePoint(-64.8, 46.1), 4326)::geography, validation_status = 'validated' where id = (select v::uuid from sd where k = 'addr');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  perform public.update_store_details((select v::uuid from sd where k = 'org'), 'Hijack', null, '1 Main', null, 'Moncton', 'E1C 1A1');
  assert false, 'stranger';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
select set_config('request.jwt.claim.sub', (select v from sd where k = 'owner'), false);
do $$ declare a record; begin
  begin
    perform public.update_store_details((select v::uuid from sd where k = 'org'), 'Shop', null, '1 Main', null, 'Halifax', 'B3H 1A1');
    assert false, 'outside NB';
  exception when others then assert sqlerrm = 'region_not_open', sqlerrm;
  end;
  -- Same address: stays on the map.
  select line1, line2, city, postal_code into a from addresses where id = (select v::uuid from sd where k = 'addr');
  assert not public.update_store_details((select v::uuid from sd where k = 'org'), 'Renamed Shop', 'Tools and tents', a.line1, a.line2, a.city, a.postal_code), 'unchanged address';
  assert (select display_name from organizations where id = (select v::uuid from sd where k = 'org')) = 'Renamed Shop', 'renamed';
  -- New address: off the map until geocoded again.
  assert public.update_store_details((select v::uuid from sd where k = 'org'), 'Renamed Shop', 'Tools and tents', '99 Rue Champlain', '', 'Dieppe', 'e1a1n4'), 'moved';
end $$;
reset role;
do $$ begin
  assert (select location is null and validation_status = 'unvalidated' and postal_code = 'E1A 1N4' from addresses where id = (select v::uuid from sd where k = 'addr')), 'cleared';
end $$;
select 'store details invariants passed';
