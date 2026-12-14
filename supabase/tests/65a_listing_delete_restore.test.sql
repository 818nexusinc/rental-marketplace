-- 0077: sellers delete listings that never had a rental, sale or giveaway; archived ones come back as drafts.
-- Runs before 66 (which empties the data).
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000007d001', 'seller@delete.test', now()),
  ('00000000-0000-0000-0000-00000007d002', 'stranger@delete.test', now());
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-00000007d001', 'Delete Seller'), ('00000000-0000-0000-0000-00000007d002', 'Stranger')
  on conflict (id) do nothing;

do $$
declare
  v_org uuid; v_loc uuid; v_cat uuid;
begin
  select o.id into v_org from organizations o where o.status = 'active' and exists (select 1 from fulfilment_locations l where l.organization_id = o.id) limit 1;
  select l.id into v_loc from fulfilment_locations l where l.organization_id = v_org limit 1;
  select c.id into v_cat from categories c where c.is_enabled limit 1;
  insert into organization_members (organization_id, profile_id, role) values (v_org, '00000000-0000-0000-0000-00000007d001', 'manager')
    on conflict do nothing;
  -- A fresh listing: opening stock only.
  insert into products (id, organization_id, category_id, title, description, status)
    values ('00000000-0000-0000-0000-00000007d101', v_org, v_cat, 'Kayak paddle', 'Light carbon paddle.', 'draft');
  insert into product_offers (product_id, offer_type, sale_price_cents, is_active) values ('00000000-0000-0000-0000-00000007d101', 'sale', 4000, true);
  insert into inventory_pools (id, product_id, location_id, quantity_on_hand) values ('00000000-0000-0000-0000-00000007d201', '00000000-0000-0000-0000-00000007d101', v_loc, 1);
  insert into stock_movements (pool_id, quantity_delta, reason) values ('00000000-0000-0000-0000-00000007d201', 1, 'received');
  -- A listing that sold once: has history.
  insert into products (id, organization_id, category_id, title, description, status)
    values ('00000000-0000-0000-0000-00000007d102', v_org, v_cat, 'Snow shovel', 'Sturdy.', 'draft');
  insert into inventory_pools (id, product_id, location_id, quantity_on_hand) values ('00000000-0000-0000-0000-00000007d202', '00000000-0000-0000-0000-00000007d102', v_loc, 0);
  insert into stock_movements (pool_id, quantity_delta, reason) values ('00000000-0000-0000-0000-00000007d202', 1, 'received'), ('00000000-0000-0000-0000-00000007d202', -1, 'sold');
end $$;

-- A stranger can't see or delete it.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000007d002', false);
do $$ begin
  assert not public.can_delete_listing('00000000-0000-0000-0000-00000007d101'), 'stranger cannot delete';
  begin perform public.delete_listing('00000000-0000-0000-0000-00000007d101'); assert false, 'stranger';
  exception when others then assert sqlerrm = 'listing_not_found', sqlerrm; end;
end $$;

-- The seller: a listing with history can only be archived; a clean one deletes.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000007d001', false);
do $$ declare v_paths text[]; begin
  assert not public.can_delete_listing('00000000-0000-0000-0000-00000007d102'), 'sold item is not deletable';
  begin perform public.delete_listing('00000000-0000-0000-0000-00000007d102'); assert false, 'history';
  exception when others then assert sqlerrm = 'listing_has_history', sqlerrm; end;

  assert public.can_delete_listing('00000000-0000-0000-0000-00000007d101'), 'clean item is deletable';
  assert (select array_agg(x) from public.deletable_listings(array['00000000-0000-0000-0000-00000007d101','00000000-0000-0000-0000-00000007d102']::uuid[]) x)
    = array['00000000-0000-0000-0000-00000007d101']::uuid[], 'batch check';
  v_paths := public.delete_listing('00000000-0000-0000-0000-00000007d101');
  assert v_paths = '{}', 'no photos to remove';
  assert not public.can_delete_listing('00000000-0000-0000-0000-00000007d101'), 'already deleted';
  assert public.delete_listing('00000000-0000-0000-0000-00000007d101') = '{}', 'deleting twice is harmless';
  -- Deleted means frozen: no restore, no status change.
  begin perform public.set_listing_status('00000000-0000-0000-0000-00000007d101', 'restore'); assert false, 'restore deleted';
  exception when others then assert sqlerrm = 'listing_not_found', sqlerrm; end;

  -- Archive and restore the other one.
  assert public.set_listing_status('00000000-0000-0000-0000-00000007d102', 'archive') = 'archived', 'archived';
  assert public.set_listing_status('00000000-0000-0000-0000-00000007d102', 'restore') = 'draft', 'restored as draft';
  begin perform public.set_listing_status('00000000-0000-0000-0000-00000007d102', 'restore'); assert false, 'restore only from archived';
  exception when others then assert sqlerrm = 'unknown_action', sqlerrm; end;
end $$;
reset role;

do $$ begin
  assert (select deleted_at is not null and status = 'archived' and description = '' from products where id = '00000000-0000-0000-0000-00000007d101'), 'retired';
  assert not exists (select 1 from product_offers where product_id = '00000000-0000-0000-0000-00000007d101' and is_active), 'offers off';
  assert exists (select 1 from stock_movements where pool_id = '00000000-0000-0000-0000-00000007d201'), 'stock journal kept';
  assert exists (select 1 from audit_events where entity_id = '00000000-0000-0000-0000-00000007d101' and action = 'listing_deleted'), 'audited';
  begin update products set title = 'Back again' where id = '00000000-0000-0000-0000-00000007d101'; assert false, 'frozen';
  exception when others then assert sqlerrm = 'listing_deleted', sqlerrm; end;
  assert public.schema_version() >= 77, 'schema version';
end $$;
