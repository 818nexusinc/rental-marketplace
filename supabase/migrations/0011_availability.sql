-- 0011 Rental availability and quotes on listing pages.
-- public_listings gains the rental terms a quote needs (columns appended), and
-- listing_availability gives free units per day for a published listing, without
-- revealing who booked or why. Booking itself still goes through app.reserve_pool,
-- which re-checks under a lock, so this is a guide for customers, never the decision.

create or replace view public.public_listings as
select
  p.share_code,
  p.title,
  p.description,
  p.condition,
  p.photo_paths,
  p.updated_at,
  c.slug as category_slug,
  c.name_en as category_name_en,
  c.name_fr as category_name_fr,
  o.handle as vendor_handle,
  o.display_name as vendor_name,
  o.kind as vendor_kind,
  app.org_public_badges(o.id) as vendor_badges,
  rent.daily_rate_cents,
  rent.weekly_rate_cents,
  rent.deposit_cents,
  sale.sale_price_cents,
  (select a.city from public.fulfilment_locations fl join public.addresses a on a.id = fl.address_id
    where fl.organization_id = o.id and fl.is_active order by fl.created_at limit 1) as vendor_city,
  (select a.province from public.fulfilment_locations fl join public.addresses a on a.id = fl.address_id
    where fl.organization_id = o.id and fl.is_active order by fl.created_at limit 1) as vendor_province,
  p.search_tsv,
  c.pilot_rank as category_rank,
  p.created_at,
  rent.min_rental_days,
  rent.max_rental_days,
  rent.cleaning_fee_cents,
  rent.booking_mode
from public.products p
join public.organizations o on o.id = p.organization_id and o.status = 'active'
join public.categories c on c.id = p.category_id and c.is_enabled
left join public.product_offers rent on rent.product_id = p.id and rent.offer_type = 'rent' and rent.is_active
left join public.product_offers sale on sale.product_id = p.id and sale.offer_type = 'sale' and sale.is_active
where p.status = 'published';

grant select on public.public_listings to anon, authenticated;

create or replace function public.listing_availability(p_share_code text, p_from date, p_days int default 60)
returns table (day date, available int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_pool uuid;
  v_on_hand int;
  v_tz text;
begin
  if p_days is null or p_days < 1 or p_days > 120 then raise exception 'days_out_of_range'; end if;
  select ip.id, ip.quantity_on_hand, fl.time_zone into v_pool, v_on_hand, v_tz
  from products p
  join product_offers o on o.product_id = p.id and o.offer_type = 'rent' and o.is_active
  join inventory_pools ip on ip.product_id = p.id
  join fulfilment_locations fl on fl.id = ip.location_id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;
  if v_pool is null then return; end if;

  -- A day counts as used by every active reservation that touches it (local time), which
  -- can understate free units on busy days but never overstates them.
  return query
  select d::date, greatest(v_on_hand - coalesce((
      select sum(r.quantity) from reservations r
      where r.pool_id = v_pool and r.status in ('held', 'confirmed')
        and (r.hold_expires_at is null or r.hold_expires_at > now())
        and r.commitment && tstzrange((d::date)::timestamp at time zone v_tz, (d::date + 1)::timestamp at time zone v_tz)
    ), 0), 0)::int
  from generate_series(p_from, p_from + (p_days - 1), interval '1 day') d;
end $$;

grant execute on function public.listing_availability to anon, authenticated;
