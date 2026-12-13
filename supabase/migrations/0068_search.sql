-- 0068_search.sql
-- Advanced search (2026-12-13 feature build): category filter values, availability for dates,
-- and details for comparing listings and showing them on a map. Map points are approximate
-- (rounded to about 1 km): many stores are people's homes.

-- Published listings whose filter values include all of p_values ({"key": "value"}).
create or replace function public.share_codes_with_attributes(p_values jsonb)
returns setof text language sql stable security definer set search_path = public as $$
  select p.share_code from products p join organizations o on o.id = p.organization_id and o.status = 'active'
  where p.status = 'published' and p.attributes @> p_values
  limit 2000
$$;

-- Published rental listings with at least one unit free for every day from p_from up to p_to.
create or replace function public.share_codes_available(p_from date, p_to date)
returns setof text language sql stable security definer set search_path = public as $$
  with params as (select greatest(p_from, current_date) as f, least(p_to, p_from + 120) as t),
  pools as (
    select p.share_code, ip.id as pool_id, ip.quantity_on_hand, fl.time_zone
    from products p
    join organizations o on o.id = p.organization_id and o.status = 'active'
    join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active
    join inventory_pools ip on ip.product_id = p.id
    join fulfilment_locations fl on fl.id = ip.location_id
    where p.status = 'published'
  )
  select pl.share_code from pools pl, params
  where params.t > params.f and not exists (
    select 1 from generate_series(params.f, params.t - 1, interval '1 day') d
    where (select coalesce(sum(r.quantity), 0) from reservations r
           where r.pool_id = pl.pool_id and r.status in ('held', 'confirmed')
             and (r.hold_expires_at is null or r.hold_expires_at > now())
             and r.commitment && tstzrange(d::timestamp at time zone pl.time_zone, (d + interval '1 day')::timestamp at time zone pl.time_zone, '[)'))
          >= pl.quantity_on_hand)
  limit 2000
$$;

-- Extra details for a set of listings: compare table and map (approximate points only).
create or replace function public.listing_details(p_codes text[])
returns table (share_code text, brand text, model text, attributes jsonb, monthly_rate_cents int, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select p.share_code, p.brand, p.model, p.attributes, po.monthly_rate_cents,
         round(st_y(loc.location::geometry)::numeric, 2)::double precision, round(st_x(loc.location::geometry)::numeric, 2)::double precision
  from products p
  join organizations o on o.id = p.organization_id and o.status = 'active'
  left join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active
  left join lateral (
    select a.location from fulfilment_locations fl join addresses a on a.id = fl.address_id
    where fl.organization_id = p.organization_id and fl.is_active and a.location is not null limit 1
  ) loc on true
  where p.status = 'published' and p.share_code = any (p_codes[1:60])
$$;

grant execute on function public.share_codes_with_attributes(jsonb), public.share_codes_available(date, date), public.listing_details(text[])
  to anon, authenticated, service_role;

create or replace function public.schema_version() returns int language sql immutable as $$ select 68 $$;
