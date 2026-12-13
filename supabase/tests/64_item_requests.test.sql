-- "Looking for" requests: posting limits, privacy of who asked, answers from stores, contact blocking.
\set ON_ERROR_STOP on
create temp table rq (k text primary key, v text);
grant all on rq to authenticated, service_role, anon;
insert into rq select 'product', p.id::text from products p join organizations o on o.id = p.organization_id and o.status = 'active'
  where p.status = 'published' order by p.created_at limit 1;
insert into rq select 'owner', m.profile_id::text from organization_members m join products p on p.organization_id = m.organization_id
  where p.id = (select v::uuid from rq where k = 'product') and m.role = 'owner';
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000c8001', 'asker@req.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000c8001', 'Amaka Okafor') on conflict (id) do update set display_name = excluded.display_name;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c8001', false);
do $$ declare v_req uuid; i int; begin
  begin perform public.save_item_request(null, 'Pressure washer', '', null, '{rent}', null, null, null, 'Toronto', 'M5V 1A1'); assert false, 'region';
  exception when others then assert sqlerrm = 'region_not_open', sqlerrm; end;
  begin perform public.save_item_request(null, 'Pressure washer', 'call 506-555-1234', null, '{rent}', null, null, null, 'Moncton', 'E1C 4B2'); assert false, 'contact';
  exception when others then assert sqlerrm = 'contact_details_blocked', sqlerrm; end;
  v_req := public.save_item_request(null, 'Pressure washer', 'For a weekend deck clean', null, '{rent,buy}', 5000, current_date + 3, current_date + 5, 'Moncton', 'e1c 4b2');
  insert into rq values ('request', v_req::text);
  for i in 1..4 loop perform public.save_item_request(null, 'Thing ' || i, '', null, '{free}', null, null, null, 'Moncton', 'E1C4B2'); end loop;
  begin perform public.save_item_request(null, 'One too many', '', null, '{free}', null, null, null, 'Moncton', 'E1C4B2'); assert false, 'limit';
  exception when others then assert sqlerrm = 'too_many_requests', sqlerrm; end;
  begin perform public.offer_listing_for_request(v_req, (select v::uuid from rq where k = 'product'), ''); assert false, 'not member';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select postal_prefix from item_requests where id = (select v::uuid from rq where k = 'request')) = 'E1C', 'only 3 characters kept';
end $$;

-- Anyone sees the request with a short name, never the profile id.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert (select asker from public.open_item_requests('washer', null, 'rent', null, 10) limit 1) = 'Amaka O.', 'short name';
  assert (select count(*) from public.open_item_requests(null, null, 'buy', 'moncton', 10)) >= 1, 'filters';
  begin perform 1 from item_requests; assert false, 'table hidden'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- The store answers with its listing; a contact detail in the note is refused.
set role authenticated;
select set_config('request.jwt.claim.sub', (select v from rq where k = 'owner'), false);
do $$ declare o uuid; begin
  begin perform public.offer_listing_for_request((select v::uuid from rq where k = 'request'), (select v::uuid from rq where k = 'product'), 'text me 506 555 1234'); assert false, 'note contact';
  exception when others then assert sqlerrm = 'contact_details_blocked', sqlerrm; end;
  o := public.offer_listing_for_request((select v::uuid from rq where k = 'request'), (select v::uuid from rq where k = 'product'), 'Ready this weekend');
  insert into rq values ('offer', o::text);
  assert (select count(*) from public.requests_for_store((select organization_id from products where id = (select v::uuid from rq where k = 'product')), 10)
          where id = (select v::uuid from rq where k = 'request')) = 0, 'answered requests drop off the store list';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c8001', false);
do $$ begin
  assert (select note from public.request_offer_listings((select v::uuid from rq where k = 'request'))) = 'Ready this weekend', 'asker sees note';
  perform public.set_request_offer_status((select v::uuid from rq where k = 'offer'), 'declined');
  perform public.set_item_request_status((select v::uuid from rq where k = 'request'), 'found');
  assert (select status from public.item_request((select v::uuid from rq where k = 'request'))) = 'found', 'found';
end $$;
select set_config('request.jwt.claim.sub', (select v from rq where k = 'owner'), false);
do $$ begin
  begin perform public.offer_listing_for_request((select v::uuid from rq where k = 'request'), (select v::uuid from rq where k = 'product'), ''); assert false, 'closed';
  exception when others then assert sqlerrm = 'request_closed', sqlerrm; end;
end $$;
reset role;
delete from item_requests where profile_id = '00000000-0000-0000-0000-0000000c8001';
select 'item request invariants passed';
