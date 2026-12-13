-- Quick start: a person's first listing creates a personal store from a postal code and town.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000e5001', 'zoe@quick.test', now()),
  ('00000000-0000-0000-0000-0000000e5002', 'solo@quick.test', now());
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-0000000e5001', 'zoé marie tremblay'),
  ('00000000-0000-0000-0000-0000000e5002', 'Solo')
on conflict (id) do update set display_name = excluded.display_name;

do $$ begin
  assert app.short_public_name('zoé marie tremblay') = 'Zoé T.', app.short_public_name('zoé marie tremblay');
  assert app.short_public_name('Solo') = 'Solo', 'one word';
  assert app.province_from_postal('E1B2C3') = 'NB', 'NB';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e5001', false);
do $$
declare v1 uuid; v2 uuid;
begin
  begin perform public.quick_start_store('12345', 'Riverview'); assert false, 'bad postal';
  exception when others then assert sqlerrm = 'postal_code_invalid', sqlerrm; end;
  begin perform public.quick_start_store('K1A 0B1', 'Ottawa'); assert false, 'region closed';
  exception when others then assert sqlerrm = 'region_not_open', sqlerrm; end;
  begin perform public.quick_start_store('E1B 2C3', ' '); assert false, 'city';
  exception when others then assert sqlerrm = 'city_required', sqlerrm; end;

  v1 := public.quick_start_store('e1b2c3', 'riverview');
  v2 := public.quick_start_store('E1C 1A1', 'Moncton');
  assert v1 = v2, 'second call returns the same store';
  assert public.store_needs_street(v1), 'street still needed';
end $$;
reset role;

do $$
declare o record;
begin
  select org.* into o from organizations org join organization_members m on m.organization_id = org.id
  where m.profile_id = '00000000-0000-0000-0000-0000000e5001' and m.role = 'owner';
  assert o.display_name = 'Zoé T.', o.display_name;
  assert o.kind = 'individual' and o.status = 'active' and o.legal_name is null, 'personal store';
  assert o.handle ~ '^zoe-t-[0-9a-f]{5}$', o.handle;
  assert (select a.postal_code || '|' || a.city || '|' || a.province from fulfilment_locations f join addresses a on a.id = f.address_id where f.organization_id = o.id)
    = 'E1B 2C3|Riverview|NB', 'pickup area';
end $$;

-- The store can list straight away.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e5002', false);
do $$
declare v uuid; c text;
begin
  v := public.quick_start_store('E1C 1A1', 'Moncton');
  select slug into c from categories where slug = 'furniture';
  perform public.save_listing(p_organization_id => v, p_product_id => null, p_category_slug => c, p_title => 'Pine desk',
    p_description => '', p_condition => 'good', p_brand => null, p_model => null, p_photo_paths => '{}',
    p_rent => null, p_sale => jsonb_build_object('sale_price_cents', 4000), p_quantity => 1, p_publish => false);
end $$;
reset role;
do $$ begin
  assert exists (select 1 from products p join organizations o on o.id = p.organization_id where p.title = 'Pine desk' and o.display_name = 'Solo'), 'listing saved';
end $$;

select 'quick start invariants passed';
