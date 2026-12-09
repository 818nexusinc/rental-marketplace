-- Local delivery: store terms, quotes by town or distance, attaching to an order, refunds.
\set ON_ERROR_STOP on

create temp table dl (k text primary key, v text);
grant all on dl to authenticated, service_role, anon;

-- Only the store's owner or manager sets delivery terms.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  perform public.set_store_delivery((select id from organizations where handle = 'moncton-tents'), true, 1500, 0, null, array['Dieppe']);
  assert false, 'customer cannot set delivery';
exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  begin
    perform public.set_store_delivery(v_org, true, 1500, 0, null, '{}');
    assert false, 'needs an area';
  exception when others then assert sqlerrm = 'area_required', sqlerrm;
  end;
  perform public.set_store_delivery(v_org, true, 1500, 100, 20, array['Dieppe', ' Riverview ', 'dieppe', '']);
  assert (select delivery_cities from fulfilment_locations where organization_id = v_org and is_active limit 1) = array['Dieppe', 'Riverview'],
    'trimmed, deduplicated, blanks dropped: ' || (select delivery_cities::text from fulfilment_locations where organization_id = v_org limit 1);
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Canoe', '', 'good', null, null,
    array[v_org || '/canoe.webp'], '{"daily_rate_cents": 5000}', '{"sale_price_cents": 90000}', 3, true);
  insert into dl values ('code', r.share_code);
end $$;
reset role;

-- Anyone sees the terms on the listing.
set role anon;
do $$
declare t record;
begin
  select * into t from public.listing_delivery_terms((select v from dl where k = 'code'));
  assert t.offers_delivery and t.fee_cents = 1500 and t.radius_km = 20 and 'Riverview' = any(t.cities), format('%s', t);
end $$;
reset role;

do $$ begin
  assert not has_function_privilege('anon', 'public.delivery_quote(text, text, double precision, double precision)', 'execute'), 'quotes are server-side';
  assert not has_function_privilege('authenticated', 'public.attach_delivery(uuid, jsonb, int, double precision, double precision)', 'execute'), 'server-only';
end $$;

-- Quotes by town while the store isn't on the map.
update addresses set location = null where id = (select address_id from fulfilment_locations fl join organizations o on o.id = fl.organization_id where o.handle = 'moncton-tents' limit 1);
set role service_role;
do $$
declare v_code text := (select v from dl where k = 'code'); q record;
begin
  select * into q from public.delivery_quote(v_code, 'DIEPPE');
  assert q.available and q.fee_cents = 1500 and q.distance_km is null, format('listed town: %s', q);
  select * into q from public.delivery_quote(v_code, (select a.city from addresses a join fulfilment_locations fl on fl.address_id = a.id join organizations o on o.id = fl.organization_id where o.handle = 'moncton-tents' limit 1));
  assert q.available, 'store''s own town';
  select * into q from public.delivery_quote(v_code, 'Fredericton');
  assert not q.available and q.reason = 'outside_delivery_area', format('%s', q);
end $$;
reset role;

-- Quotes by distance once the store is on the map (Moncton): Dieppe ~5 km in, Fredericton out.
update addresses set location = ST_SetSRID(ST_MakePoint(-64.7782, 46.0878), 4326)::geography
where id = (select address_id from fulfilment_locations fl join organizations o on o.id = fl.organization_id where o.handle = 'moncton-tents' limit 1);
set role service_role;
do $$
declare v_code text := (select v from dl where k = 'code'); q record;
begin
  select * into q from public.delivery_quote(v_code, 'Dieppe', 46.0784, -64.6873);
  assert q.available and q.distance_km between 6 and 9 and q.fee_cents = 1500 + 100 * q.distance_km, format('distance: %s', q);
  select * into q from public.delivery_quote(v_code, 'Dieppe', 45.9636, -66.6431);
  assert not q.available and q.reason = 'outside_delivery_area', format('far point wins over town name: %s', q);
  insert into dl values ('dieppe_fee', (select fee_cents from public.delivery_quote(v_code, 'Dieppe', 46.0784, -64.6873)));
end $$;

-- Attach delivery to a fresh unpaid purchase.
do $$
declare v_code text := (select v from dl where k = 'code'); v_fee int := (select v::int from dl where k = 'dieppe_fee'); a record;
begin
  select * into a from public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', v_code, 1,
    jsonb_build_object('shareCode', v_code, 'deliveryFeeCents', v_fee), 90000, 9000, 0, true);
  insert into dl values ('order', a.order_id);
  begin
    perform public.attach_delivery(a.order_id, '{"line1":"1 Main St","city":"Dieppe","postal_code":"E1A 1A1"}', v_fee + 1, 46.0784, -64.6873);
    assert false, 'fee must match';
  exception when others then assert sqlerrm = 'price_changed', sqlerrm;
  end;
  begin
    perform public.attach_delivery(a.order_id, '{"line1":"1 Main St","city":"Dieppe","postal_code":"nope"}', v_fee, 46.0784, -64.6873);
    assert false, 'postal code checked';
  exception when others then assert sqlerrm = 'invalid_address', sqlerrm;
  end;
  perform public.attach_delivery(a.order_id, '{"line1":"1 Main St","city":"Dieppe","postal_code":"E1A 1A1"}', v_fee, 46.0784, -64.6873);
  assert (select fulfilment_method from vendor_orders where order_id = a.order_id) = 'local_delivery', 'delivery order';
  assert (select delivery_fee_cents from vendor_orders where order_id = a.order_id) = v_fee, 'fee stored';
  assert (select total_charged_cents from orders where id = a.order_id) = 90000 + v_fee, 'fee in the total';
  assert (select line_subtotal_cents from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = a.order_id) = 90000 + v_fee,
    'fee on the vendor''s line (no commission on it)';
  begin
    perform public.attach_delivery(a.order_id, '{"line1":"1 Main St","city":"Dieppe","postal_code":"E1A 1A1"}', v_fee, 46.0784, -64.6873);
    assert false, 'only once';
  exception when others then assert sqlerrm = 'not_attachable', sqlerrm;
  end;
end $$;
reset role;

-- The address is visible to the customer and the store, not to others.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select city from public.order_delivery_address((select v::uuid from dl where k = 'order'))) = 'Dieppe', 'customer sees it';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$ begin
  assert (select postal_code from public.order_delivery_address((select v::uuid from dl where k = 'order'))) = 'E1A 1A1', 'store sees it';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d3', false);
do $$ begin
  assert not exists (select 1 from public.order_delivery_address((select v::uuid from dl where k = 'order'))), 'others do not';
end $$;
reset role;

-- Late renter cancellation keeps half the rental, refunds the delivery fee (and its tax) in full.
-- Rental $100 + delivery $20 = $120, HST 15% = $18, paid $138. Delivery with tax = $23.
set role service_role;
do $$
declare v_code text := (select v from dl where k = 'code'); v_today date := (now() at time zone 'America/Moncton')::date; a record; q record;
begin
  select * into a from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, v_today + 1, v_today + 3, 1,
    jsonb_build_object('shareCode', v_code, 'deliveryFeeCents', 2000), 12000, 0, 1000, 0, true, 35, 1800, null);
  update vendor_orders set fulfilment_method = 'local_delivery', delivery_fee_cents = 2000 where order_id = a.order_id;
  perform public.confirm_rental_payment(a.order_id, 'pi_dl_late', 13800, true);
  select * into q from public.cancellation_quote(a.order_id, 'customer');
  -- (13800 - 2300) / 2 + 2300 = 8050
  assert q.rule = 'late_half' and q.refund_cents = 8050, format('%s', q);
end $$;
reset role;

-- Turning delivery off clears the terms.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$ begin
  perform public.set_store_delivery((select id from organizations where handle = 'moncton-tents'), false, null, null, null, null);
end $$;
reset role;
set role service_role;
do $$ begin
  assert not (select available from public.delivery_quote((select v from dl where k = 'code'), 'Dieppe')), 'off';
end $$;
reset role;

select 'local delivery invariants passed';
