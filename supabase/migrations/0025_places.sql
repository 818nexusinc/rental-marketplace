-- 0025_places.sql
-- Store pick-up addresses get a map location from Google Geocoding (server-side), and customers
-- can search near a place. Exact locations are never published: the search returns only share
-- codes and distances rounded up to whole kilometres.

create index if not exists addresses_location_idx on public.addresses using gist (location);

-- Records a geocoding result for an address (server code only).
create or replace function public.set_address_location(
  p_address uuid, p_lat double precision, p_lng double precision, p_status text, p_ref text
) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_status not in ('validated', 'unverifiable') then raise exception 'invalid_status'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid_point';
  end if;
  update addresses
  set location = st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      validation_status = p_status, validation_provider_ref = left(p_ref, 300)
  where id = p_address;
  if not found then raise exception 'address_not_found'; end if;
end $$;

-- Published listings within p_radius_km of a point, nearest first. Distance is rounded up to
-- whole kilometres (at least 1), so a pick-up spot can't be pinpointed from search results.
create or replace function public.listings_near(p_lat double precision, p_lng double precision, p_radius_km int default 25)
returns table (share_code text, distance_km int)
language sql stable security definer set search_path = public, extensions as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g),
  stores as (
    select distinct on (fl.organization_id) fl.organization_id, a.location
    from fulfilment_locations fl join addresses a on a.id = fl.address_id
    where fl.is_active and a.location is not null
    order by fl.organization_id, fl.created_at
  )
  select p.share_code, greatest(1, ceil(st_distance(s.location, o.g) / 1000))::int
  from origin o
  join stores s on st_dwithin(s.location, o.g, least(greatest(coalesce(p_radius_km, 25), 1), 200) * 1000)
  join organizations org on org.id = s.organization_id and org.status = 'active'
  join products p on p.organization_id = s.organization_id and p.status = 'published'
  where p_lat between -90 and 90 and p_lng between -180 and 180
  order by 2, p.created_at desc
  limit 500;
$$;

revoke execute on function public.set_address_location(uuid, double precision, double precision, text, text) from public, anon, authenticated;
grant execute on function public.set_address_location(uuid, double precision, double precision, text, text) to service_role;
revoke execute on function public.listings_near(double precision, double precision, int) from public;
grant execute on function public.listings_near(double precision, double precision, int) to anon, authenticated, service_role;
