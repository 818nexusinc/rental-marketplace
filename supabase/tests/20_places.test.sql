-- Places: geocoded store addresses and the near-me search (rounded distances only).
\set ON_ERROR_STOP on

do $$
declare
  v_code text; v_address uuid;
  r record;
begin
  select p.share_code, fl.address_id into v_code, v_address
  from products p join fulfilment_locations fl on fl.organization_id = p.organization_id and fl.is_active
  join organizations o on o.id = p.organization_id and o.status = 'active'
  where p.status = 'published' limit 1;
  assert v_code is not null, 'a published listing from earlier tests';

  begin
    perform public.set_address_location(v_address, 95, 0, 'validated', 'x');
    assert false, 'latitude out of range';
  exception when others then assert sqlerrm = 'invalid_point', sqlerrm;
  end;

  -- Downtown Moncton.
  perform public.set_address_location(v_address, 46.0878, -64.7782, 'validated', 'place_test');
  assert (select validation_status from addresses where id = v_address) = 'validated', 'validated';

  -- Dieppe is ~5 km away.
  select * into r from public.listings_near(46.0989, -64.7242, 25) where share_code = v_code;
  assert r.distance_km between 4 and 6, format('about 5 km, got %s', r.distance_km);
  select * into r from public.listings_near(46.0878, -64.7782, 25) where share_code = v_code;
  assert r.distance_km = 1, 'never below 1 km';
  -- Fredericton (~150 km) is outside 25 km.
  assert not exists (select 1 from public.listings_near(45.9636, -66.6431, 25) where share_code = v_code), 'outside the radius';
end $$;

do $$ begin
  assert has_function_privilege('anon', 'public.listings_near(double precision, double precision, int)', 'execute'), 'search is public';
  assert not has_function_privilege('authenticated', 'public.set_address_location(uuid, double precision, double precision, text, text)', 'execute'), 'only the server sets locations';
end $$;
\echo 'places invariants passed'
