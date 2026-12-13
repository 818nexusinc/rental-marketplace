-- Add-ons, store agreements with signatures, and checklists.
\set ON_ERROR_STOP on
create temp table ag (k text primary key, v text);
grant all on ag to authenticated, service_role, anon;
insert into ag select 'product', p.id::text from products p join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active
  join organizations o on o.id = p.organization_id and o.status = 'active' where p.status = 'published' order by p.created_at limit 1;
insert into ag select 'code', share_code from products where id = (select v::uuid from ag where k = 'product');
insert into ag select 'org', organization_id::text from products where id = (select v::uuid from ag where k = 'product');
insert into ag select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from ag where k = 'org') and m.role = 'owner';

set role authenticated;
select set_config('request.jwt.claim.sub', (select v from ag where k = 'owner'), false);
do $$ begin
  perform public.save_listing_addons((select v::uuid from ag where k = 'product'),
    '[{"name": "Extra battery", "price_cents": 1000, "per_day": false, "max_quantity": 2}, {"name": "Delivery stand", "price_cents": 500, "per_day": true}]');
  begin
    perform public.save_listing_addons((select v::uuid from ag where k = 'product'), '[{"name": "Call 506-555-0123", "price_cents": 100}]');
    assert false, 'contact in add-on';
  exception when others then assert sqlerrm = 'contact_details_blocked', sqlerrm; end;
  perform public.publish_store_agreement((select v::uuid from ag where k = 'org'), 'Rental terms',
    'The renter returns the item clean and on time. Damage beyond normal wear is paid from the deposit.');
  perform public.publish_store_agreement((select v::uuid from ag where k = 'org'), 'Rental terms',
    'The renter returns the item clean and on time. Damage beyond normal wear is paid from the deposit. Version two.');
  perform public.save_store_checklist((select v::uuid from ag where k = 'org'), 'return', array['All parts included', ' ', 'Cleaned']);
end $$;
reset role;

set role anon;
do $$ begin
  assert (select count(*) from public.listing_addons((select v from ag where k = 'code'))) = 2, 'two add-ons';
  assert (select version from public.listing_agreement((select v from ag where k = 'code'))) = 2, 'current version';
end $$;
reset role;
do $$ begin
  assert (select items from store_checklists where organization_id = (select v::uuid from ag where k = 'org') and stage = 'return') = array['All parts included', 'Cleaned'], 'blank items dropped';
  assert (select count(*) from store_agreements where organization_id = (select v::uuid from ag where k = 'org')) = 2, 'old version kept';
end $$;

-- Only the store owner publishes; signatures are append-only and tied to the exact text.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000a6501', 'signer@agree.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000a6501', 'Sam Signer') on conflict (id) do nothing;
insert into orders (id, order_number, customer_profile_id, status, subtotal_cents, total_charged_cents)
values ('00000000-0000-0000-0000-0000000a6511', 'RM-A6511A6511', '00000000-0000-0000-0000-0000000a6501', 'pending_payment', 100, 100);
set role service_role;
do $$ declare a record; begin
  select * into a from public.listing_agreement((select v from ag where k = 'code'));
  begin perform public.record_agreement_signature('00000000-0000-0000-0000-0000000a6511', a.id, '00000000-0000-0000-0000-0000000a6501', 'Sam Signer', 'wrong');
    assert false, 'hash'; exception when others then assert sqlerrm = 'agreement_changed', sqlerrm; end;
  perform public.record_agreement_signature('00000000-0000-0000-0000-0000000a6511', a.id, '00000000-0000-0000-0000-0000000a6501', 'Sam Signer', a.body_sha256);
end $$;
reset role;
do $$ begin
  begin update agreement_signatures set signed_name = 'x'; assert false, 'mutable';
  exception when others then null; end;
  assert (select count(*) from agreement_signatures where order_id = '00000000-0000-0000-0000-0000000a6511') = 1, 'signed';
end $$;

select 'add-ons, agreements and checklists invariants passed';
