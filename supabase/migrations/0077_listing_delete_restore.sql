-- Sellers can delete a listing that has never been rented, bought or given away, and restore an
-- archived one as a draft.
--
-- A listing can't be removed row-for-row: creating it journals its opening stock in the append-only
-- stock_movements table, which keeps pointing at it. So "delete" retires it for good instead:
-- hidden everywhere (deleted_at), text and photos cleared, offers switched off, nothing left in
-- carts or features. Anything with real history (orders, reservations, inspections, stock that
-- moved for a sale, return or damage) can only be archived.

alter table public.products add column if not exists deleted_at timestamptz;
comment on column public.products.deleted_at is 'Set when the seller deleted a listing with no history (delete_listing). Hidden everywhere; frozen.';

-- A deleted listing never changes again, whichever function tries.
create or replace function app.freeze_deleted_product()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.deleted_at is not null then
    raise exception 'listing_deleted' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists products_freeze_deleted on public.products;
create trigger products_freeze_deleted before update on public.products
  for each row execute function app.freeze_deleted_product();

/** Has anything ever happened to this listing beyond being listed and having its count corrected? */
create or replace function app.listing_has_history(p_product_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.order_items oi join public.product_offers po on po.id = oi.offer_id where po.product_id = p_product_id)
      or exists (select 1 from public.reservations r
                 where r.pool_id in (select ip.id from public.inventory_pools ip where ip.product_id = p_product_id)
                    or r.asset_id in (select a.id from public.assets a where a.product_id = p_product_id))
      or exists (select 1 from public.inspections i where i.asset_id in (select a.id from public.assets a where a.product_id = p_product_id))
      or exists (select 1 from public.stock_movements sm
                 where (sm.pool_id in (select ip.id from public.inventory_pools ip where ip.product_id = p_product_id)
                     or sm.asset_id in (select a.id from public.assets a where a.product_id = p_product_id))
                   and sm.reason not in ('received', 'adjustment'))
      or exists (select 1 from public.listing_reviews lr where lr.product_id = p_product_id)
$$;
revoke all on function app.listing_has_history(uuid) from public;

/** Can the signed-in seller delete this listing? For showing or hiding the Delete button. */
create or replace function public.can_delete_listing(p_product_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_deleted timestamptz;
begin
  select p.organization_id, p.deleted_at into v_org, v_deleted from public.products p where p.id = p_product_id;
  if v_org is null or v_deleted is not null or not app.is_org_member(v_org, '{owner,manager}') then return false; end if;
  return not app.listing_has_history(p_product_id);
end $$;
revoke all on function public.can_delete_listing(uuid) from public, anon;
grant execute on function public.can_delete_listing(uuid) to authenticated;

/** The ones in this list the signed-in seller can delete (one call for a whole page of listings). */
create or replace function public.deletable_listings(p_ids uuid[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.products p
  where p.id = any(p_ids) and p.deleted_at is null
    and app.is_org_member(p.organization_id, '{owner,manager}')
    and not app.listing_has_history(p.id)
$$;
revoke all on function public.deletable_listings(uuid[]) from public, anon;
grant execute on function public.deletable_listings(uuid[]) to authenticated;

/** Deletes a listing with no history. Returns its photo paths so the app can remove the files. */
create or replace function public.delete_listing(p_product_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_product public.products;
  v_uid uuid := auth.uid();
begin
  select * into v_product from public.products p where p.id = p_product_id for update;
  if not found or not app.is_org_member(v_product.organization_id, '{owner,manager}') then
    raise exception 'listing_not_found';
  end if;
  if v_product.deleted_at is not null then return '{}'; end if;
  if app.listing_has_history(p_product_id) then raise exception 'listing_has_history'; end if;

  delete from public.cart_items ci where ci.offer_id in (select po.id from public.product_offers po where po.product_id = p_product_id);
  delete from public.featured_listings fl where fl.product_id = p_product_id;
  update public.product_offers po set is_active = false where po.product_id = p_product_id and po.is_active;
  update public.products p
     set status = 'archived', deleted_at = now(), description = '', photo_paths = '{}'
   where p.id = p_product_id;

  insert into public.audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, before_state, after_state)
  values (v_uid, 'user', v_product.organization_id, 'product', p_product_id::text, 'listing_deleted',
          jsonb_build_object('status', v_product.status, 'title', v_product.title, 'photos', coalesce(array_length(v_product.photo_paths, 1), 0)),
          jsonb_build_object('status', 'archived', 'deleted', true));
  return v_product.photo_paths;
end $$;
revoke all on function public.delete_listing(uuid) from public, anon;
grant execute on function public.delete_listing(uuid) to authenticated;

-- Archived listings can come back as drafts (the seller checks them, then publishes).
create or replace function public.set_listing_status(p_product_id uuid, p_action text)
returns public.listing_status
language plpgsql security invoker set search_path = public as $$
declare
  v_product public.products;
begin
  select * into v_product from products p where p.id = p_product_id;
  if not found or v_product.deleted_at is not null or not app.is_org_member(v_product.organization_id, '{owner,manager}') then
    raise exception 'listing_not_found';
  end if;

  if p_action = 'restore' then
    if v_product.status <> 'archived' then raise exception 'unknown_action'; end if;
    update products p set status = 'draft' where p.id = p_product_id returning * into v_product;
    return v_product.status;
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

create or replace function public.schema_version() returns int language sql immutable as $$ select 77 $$;
