-- 0055_storefront_extras.sql
-- Storefronts (spec §81): the store's logo, and its fulfilment policies shown publicly
-- (returns window and conditions, pick-up town, delivery area). Logos live in the public
-- vendor-logos bucket under the store's own folder (storage RLS from 0007).

create or replace function public.set_store_logo(p_org uuid, p_path text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if p_path is not null and p_path !~ ('^' || p_org::text || '/[0-9a-f-]{36}\.(webp|jpg|png)$') then raise exception 'invalid_path'; end if;
  update organizations set logo_path = p_path where id = p_org;
end $$;
revoke execute on function public.set_store_logo(uuid, text) from public, anon;
grant execute on function public.set_store_logo(uuid, text) to authenticated;

create or replace function public.store_policies(p_handle text)
returns table (return_days int, return_note text, pickup_city text, offers_delivery boolean, delivery_cities text[], delivery_radius_km int)
language sql stable security definer set search_path = public as $$
  select o.sale_return_days, o.sale_return_note, a.city, coalesce(fl.offers_local_delivery, false),
         coalesce(fl.delivery_cities, '{}'), fl.delivery_radius_km
  from organizations o
  left join lateral (select * from fulfilment_locations x where x.organization_id = o.id and x.is_active order by x.created_at limit 1) fl on true
  left join addresses a on a.id = fl.address_id
  where o.handle = p_handle and o.status = 'active';
$$;
grant execute on function public.store_policies(text) to anon, authenticated;
