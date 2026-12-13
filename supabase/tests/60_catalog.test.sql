-- Catalog tools: codes and scan lookup, attachments, shared catalog and requests, category filters.
\set ON_ERROR_STOP on
create temp table ct (k text primary key, v text);
grant all on ct to authenticated, service_role, anon;
insert into ct select 'product', p.id::text from products p join organizations o on o.id = p.organization_id and o.status = 'active'
  where p.status = 'published' order by p.created_at limit 1;
insert into ct select 'code', share_code from products where id = (select v::uuid from ct where k = 'product');
insert into ct select 'org', organization_id::text from products where id = (select v::uuid from ct where k = 'product');
insert into ct select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from ct where k = 'org') and m.role = 'owner';
insert into ct select 'cat', c.slug from products p join categories c on c.id = p.category_id where p.id = (select v::uuid from ct where k = 'product');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000ca701', 'admin@catalog.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000ca701', 'Cat Admin') on conflict (id) do nothing;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000ca701', 'admin');

set role authenticated;
select set_config('request.jwt.claim.sub', (select v from ct where k = 'owner'), false);
do $$ begin
  perform public.set_listing_codes((select v::uuid from ct where k = 'product'), 'DRL-001', '0 12345 67890 5', 2::smallint);
  assert (select count(*) from public.find_listing_by_code((select v::uuid from ct where k = 'org'), 'drl-001')) = 1, 'by sku';
  assert (select count(*) from public.find_listing_by_code((select v::uuid from ct where k = 'org'), '012345678905')) = 1, 'by barcode';
  assert (select count(*) from public.find_listing_by_code((select v::uuid from ct where k = 'org'), 'https://x.test/l/' || (select v from ct where k = 'code'))) = 1, 'by QR link';
  begin perform public.add_listing_attachment((select v::uuid from ct where k = 'product'), 'Manual', '00000000-0000-0000-0000-000000000000/x.pdf', 100);
    assert false, 'path outside store'; exception when others then assert sqlerrm = 'invalid_path', sqlerrm; end;
  perform public.add_listing_attachment((select v::uuid from ct where k = 'product'), 'User manual', (select v from ct where k = 'org') || '/m.pdf', 1000);
  perform public.request_catalog_product((select v::uuid from ct where k = 'org'), 'Honda EU2200i generator', 'Honda', 'EU2200i', 'Popular for events');
  begin perform public.save_catalog_product(null, (select v from ct where k = 'cat'), 'x y z', null, null, '', null, true);
    assert false, 'store adds to catalog'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin assert (select count(*) from public.listing_attachments((select v from ct where k = 'code'))) = 1, 'attachment public'; end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ca701', false);
do $$ declare v_new uuid; begin
  v_new := public.save_catalog_product(null, (select v from ct where k = 'cat'), 'Honda EU2200i generator', 'Honda', 'EU2200i', 'Quiet inverter generator',
         6500, true, (select id from catalog_requests where title = 'Honda EU2200i generator'));
  assert (select status from catalog_requests where catalog_product_id = v_new) = 'added', 'request closed';
  perform public.save_category_filter((select v from ct where k = 'cat'), 'power_source', 'Power source', 'Alimentation', array['Battery', 'Corded', 'Gas']);
end $$;
select set_config('request.jwt.claim.sub', (select v from ct where k = 'owner'), false);
do $$ begin
  perform public.set_listing_attributes((select v::uuid from ct where k = 'product'), '{"power_source": "Battery", "hacked": "x", "colour": "red"}');
end $$;
reset role;
do $$ begin
  assert (select attributes ->> 'power_source' from products where id = (select v::uuid from ct where k = 'product')) = 'Battery', 'known value kept';
  assert (select attributes ? 'hacked' from products where id = (select v::uuid from ct where k = 'product')) = false, 'unknown key dropped';
end $$;
select 'catalog invariants passed';

-- Search helpers (0068).
set role anon;
do $$ begin
  assert (select count(*) from public.share_codes_with_attributes('{"power_source": "Battery"}')) >= 1, 'attribute search';
  assert (select count(*) from public.share_codes_with_attributes('{"power_source": "Gas"}')) = 0, 'no gas';
  perform public.share_codes_available(current_date + 1, current_date + 3);
  perform * from public.listing_details(array[(select v from ct where k = 'code')]);
end $$;
reset role;
select 'search helpers passed';
