-- 0010 Browse and search: the public listing view gains a search vector, the category's
-- rank and the listing's dates, so customers can search and filter published listings.
-- Columns are only appended, so existing queries keep working.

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
  p.created_at
from public.products p
join public.organizations o on o.id = p.organization_id and o.status = 'active'
join public.categories c on c.id = p.category_id and c.is_enabled
left join public.product_offers rent on rent.product_id = p.id and rent.offer_type = 'rent' and rent.is_active
left join public.product_offers sale on sale.product_id = p.id and sale.offer_type = 'sale' and sale.is_active
where p.status = 'published';

grant select on public.public_listings to anon, authenticated;
