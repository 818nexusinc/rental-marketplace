-- 0007 Listing creation: photo storage, one atomic "save listing" call, and publish checks.
-- Safe to run once on a project that already has 0001-0006.

-- ---------------------------------------------------------------------------
-- Schema access. RLS policies call app.is_org_member and friends with the caller's
-- privileges, so signed-in users (and anon, for public reads) need USAGE on the schema.
-- Functions that must only run from trusted jobs lose their default PUBLIC execute.
-- ---------------------------------------------------------------------------

grant usage on schema app to anon, authenticated;
revoke execute on function app.release_expired_holds() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant usage on schema app to service_role';
    execute 'grant execute on function app.release_expired_holds() to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Storage: public buckets, files kept under "<organization id>/<file>".
-- Members can upload and remove files only in their own store's folder.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-photos', 'listing-photos', true, 3145728, '{image/webp,image/jpeg,image/png}'),
  ('vendor-logos', 'vendor-logos', true, 1048576, '{image/webp,image/jpeg,image/png}')
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function app.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin
  return p::uuid;
exception when invalid_text_representation then
  return null;
end $$;

-- The store a storage path belongs to: its first folder, when that is a UUID.
create or replace function app.storage_org(p_name text) returns uuid
language sql immutable as $$
  select app.try_uuid(split_part(p_name, '/', 1))
$$;

drop policy if exists store_media_member_read on storage.objects;
drop policy if exists store_media_member_insert on storage.objects;
drop policy if exists store_media_member_update on storage.objects;
drop policy if exists store_media_member_delete on storage.objects;

create policy store_media_member_read on storage.objects for select to authenticated
  using (bucket_id in ('listing-photos', 'vendor-logos') and app.is_org_member(app.storage_org(name)));
create policy store_media_member_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('listing-photos', 'vendor-logos')
              and app.is_org_member(app.storage_org(name), '{owner,manager,staff}'));
create policy store_media_member_update on storage.objects for update to authenticated
  using (bucket_id in ('listing-photos', 'vendor-logos') and app.is_org_member(app.storage_org(name), '{owner,manager,staff}'))
  with check (bucket_id in ('listing-photos', 'vendor-logos') and app.is_org_member(app.storage_org(name), '{owner,manager,staff}'));
create policy store_media_member_delete on storage.objects for delete to authenticated
  using (bucket_id in ('listing-photos', 'vendor-logos') and app.is_org_member(app.storage_org(name), '{owner,manager,staff}'));

-- ---------------------------------------------------------------------------
-- Listing rules enforced on every write, whatever the caller.
-- ---------------------------------------------------------------------------

create or replace function app.check_listing() returns trigger
language plpgsql set search_path = public as $$
declare
  v_path text;
begin
  if coalesce(array_length(new.photo_paths, 1), 0) > 10 then
    raise exception 'too_many_photos' using errcode = 'check_violation';
  end if;
  -- Photos must live in this store's own folder, so a listing can't show another store's files.
  foreach v_path in array new.photo_paths loop
    if app.storage_org(v_path) is distinct from new.organization_id or v_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,64}\.(webp|jpg|png)$' then
      raise exception 'photo_not_in_store' using errcode = 'check_violation';
    end if;
  end loop;

  if new.status in ('published', 'pending_review') then
    if coalesce(array_length(new.photo_paths, 1), 0) = 0 then
      raise exception 'photo_required' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from product_offers o where o.product_id = new.id and o.is_active) then
      raise exception 'offer_required' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from organizations o where o.id = new.organization_id and o.status = 'active') then
      raise exception 'store_not_active' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

-- Fires after products_listing_review (triggers run in name order), so it sees the final status.
create trigger products_publish_check before insert or update on public.products
  for each row execute function app.check_listing();

-- Price history is written by a trigger on offers; vendors can't write the history table
-- themselves, so the trigger runs as its owner.
alter function app.record_offer_price() security definer set search_path = public;

-- Vendors record stock changes for their own pools (the journal stays append-only).
create policy movements_member_insert on public.stock_movements for insert
  with check (pool_id is not null and actor_profile_id = auth.uid() and exists (
    select 1 from public.inventory_pools ip join public.products p on p.id = ip.product_id
    where ip.id = pool_id and app.is_org_member(p.organization_id, '{owner,manager,warehouse}')));

-- ---------------------------------------------------------------------------
-- save_listing: create or update a listing, its rent and sale offers and its stock in
-- one transaction. Runs as the caller, so RLS and the review trigger apply as usual.
--   p_rent: null to switch renting off, else
--           {"daily_rate_cents", "weekly_rate_cents"?, "deposit_cents"?, "min_rental_days"?, "booking_mode"?}
--   p_sale: null to switch selling off, else {"sale_price_cents"}
-- Returns the listing id, share code and resulting status (pending_review for categories
-- that need a check before going live).
-- ---------------------------------------------------------------------------

create or replace function public.save_listing(
  p_organization_id uuid,
  p_product_id uuid,
  p_category_slug text,
  p_title text,
  p_description text,
  p_condition text,
  p_brand text,
  p_model text,
  p_photo_paths text[],
  p_rent jsonb,
  p_sale jsonb,
  p_quantity int,
  p_publish boolean
) returns table (product_id uuid, share_code text, status public.listing_status)
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_category public.categories;
  v_product public.products;
  v_location uuid;
  v_pool public.inventory_pools;
  v_reserved int;
  v_target public.listing_status;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not app.is_org_member(p_organization_id, '{owner,manager}') then raise exception 'not_a_member'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'title_required'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then raise exception 'quantity_invalid'; end if;
  if p_rent is null and p_sale is null then raise exception 'offer_required'; end if;

  select * into v_category from categories c where c.slug = p_category_slug and c.is_enabled;
  if not found then raise exception 'category_not_found'; end if;
  if (p_rent is not null and not 'rent' = any (v_category.allowed_offer_types))
     or (p_sale is not null and not 'sale' = any (v_category.allowed_offer_types)) then
    raise exception 'offer_type_not_allowed';
  end if;
  if p_rent is not null and coalesce((p_rent ->> 'daily_rate_cents')::int, 0) <= 0 then
    raise exception 'daily_rate_required';
  end if;
  if p_sale is not null and coalesce((p_sale ->> 'sale_price_cents')::int, 0) <= 0 then
    raise exception 'sale_price_required';
  end if;

  select fl.id into v_location from fulfilment_locations fl
  where fl.organization_id = p_organization_id and fl.is_active order by fl.created_at limit 1;
  if v_location is null then raise exception 'location_required'; end if;

  if p_product_id is null then
    insert into products (organization_id, category_id, title, description, condition, brand, model, photo_paths, status)
    values (p_organization_id, v_category.id, trim(p_title), coalesce(p_description, ''), p_condition,
            nullif(trim(p_brand), ''), nullif(trim(p_model), ''), coalesce(p_photo_paths, '{}'), 'draft')
    returning * into v_product;
  else
    select * into v_product from products p where p.id = p_product_id and p.organization_id = p_organization_id;
    if not found then raise exception 'listing_not_found'; end if;
    if v_product.status in ('rejected', 'archived') then raise exception 'listing_locked'; end if;
  end if;

  -- Offers first, so the publish check on the product sees them. Switching an offer off
  -- deactivates it rather than deleting it, because past orders point at it.
  if p_rent is not null then
    insert into product_offers as o (product_id, offer_type, inventory_mode, daily_rate_cents, weekly_rate_cents,
                                     deposit_cents, min_rental_days, booking_mode, is_active)
    values (v_product.id, 'rent', 'pooled', (p_rent ->> 'daily_rate_cents')::int, nullif(p_rent ->> 'weekly_rate_cents', '')::int,
            coalesce((p_rent ->> 'deposit_cents')::int, 0), coalesce((p_rent ->> 'min_rental_days')::int, 1),
            coalesce(p_rent ->> 'booking_mode', 'instant'), true)
    on conflict on constraint product_offers_product_id_offer_type_key do update set
      daily_rate_cents = excluded.daily_rate_cents, weekly_rate_cents = excluded.weekly_rate_cents,
      deposit_cents = excluded.deposit_cents, min_rental_days = excluded.min_rental_days,
      booking_mode = excluded.booking_mode, is_active = true
    where (o.daily_rate_cents, o.weekly_rate_cents, o.deposit_cents, o.min_rental_days, o.booking_mode, o.is_active)
          is distinct from (excluded.daily_rate_cents, excluded.weekly_rate_cents, excluded.deposit_cents,
                            excluded.min_rental_days, excluded.booking_mode, true);
  else
    update product_offers o set is_active = false where o.product_id = v_product.id and o.offer_type = 'rent' and o.is_active;
  end if;

  if p_sale is not null then
    insert into product_offers as o (product_id, offer_type, inventory_mode, sale_price_cents, is_active)
    values (v_product.id, 'sale', 'pooled', (p_sale ->> 'sale_price_cents')::int, true)
    on conflict on constraint product_offers_product_id_offer_type_key do update set
      sale_price_cents = excluded.sale_price_cents, is_active = true
    where (o.sale_price_cents, o.is_active) is distinct from (excluded.sale_price_cents, true);
  else
    update product_offers o set is_active = false where o.product_id = v_product.id and o.offer_type = 'sale' and o.is_active;
  end if;

  -- Stock: one pool per listing at the store's main location; every change is journaled.
  select * into v_pool from inventory_pools ip where ip.product_id = v_product.id and ip.location_id = v_location;
  if not found then
    insert into inventory_pools (product_id, location_id, quantity_on_hand)
    values (v_product.id, v_location, p_quantity) returning * into v_pool;
    insert into stock_movements (pool_id, quantity_delta, reason, actor_profile_id)
    values (v_pool.id, p_quantity, 'received', v_uid);
  elsif v_pool.quantity_on_hand <> p_quantity then
    -- Never drop below what's already promised to customers.
    select coalesce(sum(r.quantity), 0) into v_reserved from reservations r
    where r.pool_id = v_pool.id and r.status in ('held', 'confirmed') and upper(r.commitment) > now();
    if p_quantity < v_reserved then raise exception 'quantity_below_reserved'; end if;
    update inventory_pools ip set quantity_on_hand = p_quantity where ip.id = v_pool.id;
    insert into stock_movements (pool_id, quantity_delta, reason, actor_profile_id)
    values (v_pool.id, p_quantity - v_pool.quantity_on_hand, 'adjustment', v_uid);
  end if;

  -- Publishing asks for 'published'; the review trigger may hold it as pending_review.
  -- Saving without publishing keeps a live listing live and a draft a draft.
  v_target := case
    when p_publish and v_product.status in ('published', 'pending_review') then v_product.status
    when p_publish then 'published'
    else v_product.status
  end;

  update products p set
    category_id = v_category.id,
    title = trim(p_title),
    description = coalesce(p_description, ''),
    condition = p_condition,
    brand = nullif(trim(p_brand), ''),
    model = nullif(trim(p_model), ''),
    photo_paths = coalesce(p_photo_paths, '{}'),
    status = v_target
  where p.id = v_product.id
  returning * into v_product;

  return query select v_product.id, v_product.share_code, v_product.status;
end $$;

grant execute on function public.save_listing to authenticated;

-- Pause, resume or archive a listing. Resuming re-runs the publish and review checks.
create or replace function public.set_listing_status(p_product_id uuid, p_action text)
returns public.listing_status
language plpgsql security invoker set search_path = public as $$
declare
  v_product public.products;
begin
  select * into v_product from products p where p.id = p_product_id;
  if not found or not app.is_org_member(v_product.organization_id, '{owner,manager}') then
    raise exception 'listing_not_found';
  end if;
  if v_product.status in ('rejected', 'archived') then raise exception 'listing_locked'; end if;

  update products p set status = case p_action
      when 'pause' then 'paused'::public.listing_status
      when 'resume' then 'published'::public.listing_status
      when 'archive' then 'archived'::public.listing_status
      else null end
  where p.id = p_product_id
  returning * into v_product;
  if v_product.status is null then raise exception 'unknown_action'; end if;
  return v_product.status;
exception when not_null_violation then
  raise exception 'unknown_action';
end $$;

grant execute on function public.set_listing_status to authenticated;
