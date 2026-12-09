-- 0019_giveaways.sql
-- Giveaways (founder request 2026-12-09): people list items they no longer need for free,
-- pick-up only, to encourage decluttering. A giveaway is a sale offer priced at 0. Claiming one
-- needs no payment, no Stripe account and no commission: the claim reserves the unit for the
-- claimer until the giver marks it picked up, or releases it (no-show, or the claimer cancels).
-- Limits keep it fair: one unit per claim, one open claim per item per person, at most 3 open
-- giveaway claims per person.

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
  -- A sale price of 0 makes the listing a giveaway: free, pick-up only, and never also for rent.
  if p_sale is not null and ((p_sale ->> 'sale_price_cents') is null or (p_sale ->> 'sale_price_cents')::int < 0) then
    raise exception 'sale_price_required';
  end if;
  if p_sale is not null and (p_sale ->> 'sale_price_cents')::int = 0 and p_rent is not null then
    raise exception 'giveaway_not_rentable';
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

create or replace function public.claim_giveaway(p_customer uuid, p_share_code text, p_snapshot jsonb default '{}')
returns table (order_id uuid, order_number text)
language plpgsql security definer set search_path = public as $$
declare
  v_product record;
  v_reservation uuid;
  v_order uuid;
  v_number text;
  v_vendor_order uuid;
  v_item uuid;
  v_fulfilment uuid;
begin
  select p.id as product_id, p.organization_id, so.id as offer_id, ip.id as pool_id, ip.location_id
    into v_product
  from products p
  join organizations o on o.id = p.organization_id and o.status = 'active'
  join product_offers so on so.product_id = p.id and so.offer_type = 'sale' and so.is_active and so.sale_price_cents = 0
  join inventory_pools ip on ip.product_id = p.id
  where p.share_code = p_share_code and p.status = 'published'
  limit 1;
  if v_product.product_id is null then raise exception 'listing_unavailable'; end if;
  if exists (select 1 from organization_members m where m.organization_id = v_product.organization_id and m.profile_id = p_customer)
    then raise exception 'own_listing'; end if;

  -- One claim at a time per person (locks the person's profile row so two tabs can't race).
  perform 1 from profiles where id = p_customer for update;
  if exists (select 1 from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id
             join vendor_orders vo on vo.id = oi.vendor_order_id join orders od on od.id = vo.order_id
             where od.customer_profile_id = p_customer and oi.offer_id = v_product.offer_id and sf.status = 'confirmed')
    then raise exception 'already_claimed'; end if;
  if (select count(*) from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id
      join vendor_orders vo on vo.id = oi.vendor_order_id join orders od on od.id = vo.order_id
      where od.customer_profile_id = p_customer and sf.status = 'confirmed' and oi.line_subtotal_cents = 0) >= 3
    then raise exception 'too_many_claims'; end if;

  v_reservation := app.reserve_pool(v_product.pool_id, 1, 'sale', tstzrange(now(), 'infinity', '[)'), null, null);
  update reservations set status = 'confirmed' where id = v_reservation;

  insert into orders (customer_profile_id, subtotal_cents, fees_cents, tax_cents, deposit_hold_cents, total_charged_cents, status, is_sandbox)
  values (p_customer, 0, 0, 0, 0, 0, 'confirmed', false)
  returning id, orders.order_number into v_order, v_number;

  insert into vendor_orders (order_id, organization_id, location_id, fulfilment_method, commission_cents)
  values (v_order, v_product.organization_id, v_product.location_id, 'pickup', 0)
  returning id into v_vendor_order;

  insert into order_items (vendor_order_id, offer_id, offer_type, quantity, price_snapshot, line_subtotal_cents, deposit_cents)
  values (v_vendor_order, v_product.offer_id, 'sale', 1, coalesce(p_snapshot, '{}') || '{"kind": "giveaway"}', 0, 0)
  returning id into v_item;
  update reservations set order_item_id = v_item where id = v_reservation;

  insert into sale_fulfilments (order_item_id, status) values (v_item, 'confirmed') returning id into v_fulfilment;
  insert into protection_records (vendor_order_id, insurance_status, has_security_deposit)
  values (v_vendor_order, 'unavailable', false);
  insert into order_status_history (subject_type, subject_id, to_status, actor_profile_id, note) values
    ('order', v_order, 'confirmed', p_customer, 'giveaway claimed'),
    ('sale_fulfilment', v_fulfilment, 'confirmed', p_customer, 'giveaway claimed');

  return query select v_order, v_number;
end $$;

-- The giver (no-show) or the claimer (changed their mind) gives the item back to the pool.
-- Only free claims: paid sales are cancelled through refunds.
create or replace function public.release_giveaway_claim(p_fulfilment_id uuid, p_actor uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v record;
begin
  select sf.id, sf.status, oi.line_subtotal_cents, vo.order_id into v
  from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where sf.id = p_fulfilment_id for update of sf;
  if v.id is null then raise exception 'not_found'; end if;
  if v.line_subtotal_cents <> 0 then raise exception 'not_a_giveaway'; end if;
  if v.status <> 'confirmed' then raise exception 'invalid_transition' using detail = v.status::text || ' -> cancelled'; end if;
  -- Cancelling the order cancels the claim and frees the unit (orders_cancel_sales trigger).
  update orders set status = 'cancelled' where id = v.order_id;
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
  values ('order', v.order_id, 'confirmed', 'cancelled', p_actor, coalesce(p_note, 'giveaway released'));
end $$;

revoke execute on function public.claim_giveaway(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.claim_giveaway(uuid, text, jsonb) to service_role;
revoke execute on function public.release_giveaway_claim(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.release_giveaway_claim(uuid, uuid, text) to service_role;
