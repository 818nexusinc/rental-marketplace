-- Listing creation: save_listing, publish checks, stock journal, status changes, photo storage.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'lister@example.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'stranger@example.test');

-- Supabase grants table privileges to signed-in users and leaves the rest to RLS; do the same here.
grant usage on schema public, auth, storage to authenticated;
-- table grants come from the Supabase-like defaults in local-auth-stub.sql
grant all on storage.objects to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);

create temp table t (k text primary key, v text);

do $$
declare
  v_org uuid;
  r record;
  v_pool uuid;
  v_photo text;
begin
  v_org := public.create_vendor_organization('individual', 'Fredericton Gear', null, 'fton-gear', '{rental,retail}',
    '1 Queen St', null, 'Fredericton', 'NB', 'E3B 1A1');
  insert into t values ('org', v_org);
  v_photo := v_org || '/0f6b2a4c-photo.webp';

  -- A draft can be saved without photos
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Four-person tent', 'Easy setup', 'good',
    'MEC', null, '{}', '{"daily_rate_cents": 2500, "deposit_cents": 5000}', null, 2, false);
  assert r.status = 'draft', 'saved as draft';
  assert r.share_code ~ '^[0-9A-HJKMNP-TV-Z]{8}$', 'share code assigned';
  insert into t values ('tent', r.product_id);
  assert (select count(*) from public.product_offers where product_id = r.product_id and is_active) = 1, 'rent offer';
  assert (select inventory_mode from public.product_offers where product_id = r.product_id) = 'pooled', 'pooled stock';
  select id into v_pool from public.inventory_pools where product_id = r.product_id;
  assert (select quantity_on_hand from public.inventory_pools where id = v_pool) = 2, 'stock 2';
  assert (select sum(quantity_delta) from public.stock_movements where pool_id = v_pool) = 2, 'stock journaled';
  assert exists (select 1 from public.offer_price_history h join public.product_offers o on o.id = h.offer_id
                 where o.product_id = r.product_id), 'price history recorded';

  -- Publishing needs a photo
  begin
    perform public.save_listing(v_org, r.product_id, 'camping-outdoor', 'Four-person tent', 'Easy setup', 'good',
      'MEC', null, '{}', '{"daily_rate_cents": 2500}', null, 2, true);
    raise exception 'expected photo_required';
  exception when check_violation then if sqlerrm <> 'photo_required' then raise; end if;
  end;

  -- With a photo it publishes; add a sale offer and raise stock in the same save
  select * into r from public.save_listing(v_org, r.product_id, 'camping-outdoor', 'Four-person tent', 'Easy setup', 'good',
    'MEC', null, array[v_photo], '{"daily_rate_cents": 2500, "weekly_rate_cents": 12000}', '{"sale_price_cents": 18000}', 3, true);
  assert r.status = 'published', 'published';
  assert (select sale_price_cents from public.public_listings where share_code = r.share_code) = 18000, 'sale price public';
  assert (select weekly_rate_cents from public.public_listings where share_code = r.share_code) = 12000, 'weekly rate public';
  assert (select sum(quantity_delta) from public.stock_movements where pool_id = v_pool) = 3, 'adjustment journaled';

  -- Switching renting off deactivates the offer, it isn't deleted
  perform public.save_listing(v_org, r.product_id, 'camping-outdoor', 'Four-person tent', 'Easy setup', 'good',
    'MEC', null, array[v_photo], null, '{"sale_price_cents": 17000}', 3, false);
  assert (select status from public.products where id = r.product_id) = 'published', 'saving keeps it live';
  assert (select not is_active from public.product_offers where product_id = r.product_id and offer_type = 'rent'), 'rent off';
  assert (select daily_rate_cents from public.public_listings where share_code = r.share_code) is null, 'no rent price public';

  -- Photos from another store's folder are refused
  begin
    perform public.save_listing(v_org, r.product_id, 'camping-outdoor', 'Four-person tent', '', 'good', null, null,
      array['11111111-1111-1111-1111-111111111111/x.webp'], null, '{"sale_price_cents": 17000}', 3, false);
    raise exception 'expected photo_not_in_store';
  exception when check_violation then if sqlerrm <> 'photo_not_in_store' then raise; end if;
  end;

  -- Input checks
  begin
    perform public.save_listing(v_org, null, 'camping-outdoor', 'Tarp', '', 'good', null, null, '{}', null, null, 1, false);
    raise exception 'expected offer_required';
  exception when raise_exception then if sqlerrm <> 'offer_required' then raise; end if;
  end;
  begin
    perform public.save_listing(v_org, null, 'no-such-category', 'Tarp', '', 'good', null, null, '{}', null, '{"sale_price_cents": 100}', 1, false);
    raise exception 'expected category_not_found';
  exception when raise_exception then if sqlerrm <> 'category_not_found' then raise; end if;
  end;

  -- Baby & kids listings are held for review when the vendor publishes
  select * into r from public.save_listing(v_org, null, 'baby-kids', 'Travel crib', '', 'like_new', null, null,
    array[v_org || '/crib.webp'], '{"daily_rate_cents": 1500}', null, 1, true);
  assert r.status = 'pending_review', 'held for review';
  insert into t values ('crib', r.product_id);

  -- Pause and resume; resuming a review listing goes back to review, not live
  assert public.set_listing_status((select v::uuid from t where k = 'tent'), 'pause') = 'paused', 'paused';
  assert (select count(*) from public.public_listings where title = 'Four-person tent') = 0, 'paused is hidden';
  assert public.set_listing_status((select v::uuid from t where k = 'tent'), 'resume') = 'published', 'resumed';
  perform public.set_listing_status(r.product_id, 'pause');
  assert public.set_listing_status(r.product_id, 'resume') = 'pending_review', 'resume goes through review';

  -- Photo storage: upload into own folder only
  insert into storage.objects (bucket_id, name) values ('listing-photos', v_photo);
  begin
    insert into storage.objects (bucket_id, name) values ('listing-photos', '11111111-1111-1111-1111-111111111111/evil.webp');
    raise exception 'expected storage RLS refusal';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Someone else can neither edit the listing nor upload into the store's folder
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', false);
do $$ begin
  begin
    perform public.save_listing((select v::uuid from t where k = 'org'), (select v::uuid from t where k = 'tent'),
      'camping-outdoor', 'Mine now', '', 'good', null, null, '{}', null, '{"sale_price_cents": 1}', 1, false);
    raise exception 'expected not_a_member';
  exception when raise_exception then if sqlerrm <> 'not_a_member' then raise; end if;
  end;
  begin
    perform public.set_listing_status((select v::uuid from t where k = 'tent'), 'archive');
    raise exception 'expected listing_not_found';
  exception when raise_exception then if sqlerrm <> 'listing_not_found' then raise; end if;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('listing-photos', (select v from t where k = 'org') || '/sneaky.webp');
    raise exception 'expected storage RLS refusal';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from storage.objects) = 0, 'stranger sees no store files';
end $$;

reset role;
\echo 'listing invariants passed'
