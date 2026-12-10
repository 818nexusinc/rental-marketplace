\set ON_ERROR_STOP on
create temp table si2 (k text primary key, v text);
grant all on si2 to authenticated, service_role;
insert into si2 select 'product', p.id::text from products p join organizations o on o.id = p.organization_id and o.status = 'active' where p.status = 'published' order by p.created_at limit 1;
insert into si2 select 'org', organization_id::text from products where id = (select v::uuid from si2 where k = 'product');
insert into si2 select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from si2 where k = 'org') and m.role = 'owner';

set role authenticated;
select set_config('request.jwt.claim.sub', (select v from si2 where k = 'owner'), false);
do $$ declare v_box uuid; begin
  insert into packaging_profiles (organization_id, name, length_cm, width_cm, height_cm) values ((select v::uuid from si2 where k = 'org'), 'Medium box', 40, 30, 20) returning id into v_box;
  begin
    insert into product_shipping (product_id, organization_id, can_ship) values ((select v::uuid from si2 where k = 'product'), (select v::uuid from si2 where k = 'org'), true);
    assert false, 'shippable without measurements';
  exception when check_violation then null;
  end;
  assert (select missing from public.store_shipping_readiness((select v::uuid from si2 where k = 'org')) where product_id = (select v::uuid from si2 where k = 'product')) = '{box,weight}', 'missing listed';
  insert into product_shipping (product_id, organization_id, can_ship, packaging_profile_id, item_weight_kg)
  values ((select v::uuid from si2 where k = 'product'), (select v::uuid from si2 where k = 'org'), true, v_box, 3.5);
  assert (select missing from public.store_shipping_readiness((select v::uuid from si2 where k = 'org')) where product_id = (select v::uuid from si2 where k = 'product')) = '{}', 'ready';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  assert (select count(*) from packaging_profiles) = 0, 'private';
  begin
    insert into packaging_profiles (organization_id, name, length_cm, width_cm, height_cm) values ((select v::uuid from si2 where k = 'org'), 'Hijack', 1, 1, 1);
    assert false, 'stranger writes';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from corporate_insurance_policies) = 0, 'register is staff only';
end $$;
reset role;

set role service_role;
do $$ declare v uuid; begin
  begin
    perform public.save_corporate_policy('00000000-0000-0000-0000-0000000f0003', null, '{}');
    assert false, 'non staff';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  v := public.save_corporate_policy('00000000-0000-0000-0000-0000000f0001', null, jsonb_build_object(
    'insurer', 'Example Mutual', 'policy_number', 'CGL-123', 'coverage', 'commercial_general_liability',
    'limit_per_occurrence_cents', 200000000, 'starts_on', '2027-01-01', 'ends_on', '2028-01-01'));
  assert (select covers_platform_users from corporate_insurance_policies where id = v) = false, 'does not cover users by default';
end $$;
reset role;
do $$ begin
  begin
    insert into shipments (vendor_order_id, direction, provider, is_sandbox) select id, 'outbound', 'freightcom', true from vendor_orders limit 1;
    insert into shipment_events (shipment_id, status, occurred_at) select id, 'created', now() from shipments limit 1;
    update shipment_events set status = 'x';
    assert false, 'events append-only';
  exception when others then null;
  end;
end $$;
select 'shipping and insurance foundation invariants passed';
