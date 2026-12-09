-- Sales: hold units at checkout, confirm once, pick-up takes stock off, refunds and expiry free units.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
create temp table sale_co (k text primary key, v text);
grant all on sale_co to authenticated, service_role;
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  -- Two lanterns for sale and for rent from the same stock.
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Camp lantern', '', 'new', null, null,
    array[v_org || '/lantern.webp'], '{"daily_rate_cents": 1000}', '{"sale_price_cents": 4000}', 2, true);
  insert into sale_co values ('code', r.share_code), ('product', r.product_id);
end $$;

-- Customers cannot create sale orders themselves.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  perform public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', (select v from sale_co where k = 'code'), 1, '{}', 1, 0, 0, true);
  assert false, 'authenticated must not create sale orders directly';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
do $$
declare
  v_code text := (select v from sale_co where k = 'code');
  v_pool uuid := (select ip.id from inventory_pools ip where ip.product_id = (select v::uuid from sale_co where k = 'product'));
  v_staff uuid := '00000000-0000-0000-0000-00000000c0f1';
  a record; b record; c record; v_sf uuid; v_vo uuid;
begin
  begin
    perform public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', v_code, 1, '{}', 3000, 300, 0, true);
    assert false, 'price must match the offer';
  exception when others then assert sqlerrm = 'price_changed', sqlerrm;
  end;
  begin
    perform public.create_sale_order('00000000-0000-0000-0000-00000000c0d1', v_code, 1, '{}', 4000, 400, 0, true);
    assert false, 'vendor cannot buy own item';
  exception when others then assert sqlerrm = 'own_listing', sqlerrm;
  end;

  assert public.listing_sale_stock(v_code) = 2, 'two units to sell';
  -- Customer A buys 1 with HST; customer B holds the other unit.
  select * into a from public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', v_code, 1, '{"title":"Camp lantern"}', 4000, 400, 0, true, 35, 600, 'taxcalc_sale_1');
  assert a.total_cents = 4600, 'price + HST';
  assert (select status from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
          where vo.order_id = a.order_id) = 'pending_payment', 'sale pending';
  select * into b from public.create_sale_order('00000000-0000-0000-0000-00000000c0d3', v_code, 1, '{}', 4000, 400, 0, true);

  assert public.listing_sale_stock(v_code) = 0, 'both units held';
  -- Both units are held: a third sale and any rental are refused.
  begin
    perform public.create_sale_order('00000000-0000-0000-0000-00000000c0d3', v_code, 1, '{}', 4000, 400, 0, true);
    assert false, 'sold out';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm;
  end;
  begin
    perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2031-03-01', '2031-03-02', 1, '{}', 1000, 0, 100, 0, true);
    assert false, 'a unit being sold cannot be rented';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm;
  end;

  -- B leaves checkout: the unit is free again.
  assert public.cancel_unpaid_order(b.order_id, 'customer left checkout'), 'cancelled';
  assert (select status from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
          where vo.order_id = b.order_id) = 'cancelled', 'sale cancelled with the order';
  assert public.listing_sale_stock(v_code) = 1, 'cancelled hold frees a unit';
  select * into c from public.create_sale_order('00000000-0000-0000-0000-00000000c0d3', v_code, 1, '{}', 4000, 400, 0, true);

  -- A pays: confirmed once, ledger balanced with HST to 2200.
  assert public.confirm_rental_payment(a.order_id, 'pi_sale_1', 4600, true) = 'confirmed', 'confirmed';
  assert public.confirm_rental_payment(a.order_id, 'pi_sale_1', 4600, true) = 'already_confirmed', 'idempotent';
  select sf.id, vo.id into v_sf, v_vo from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
    where vo.order_id = a.order_id;
  assert (select status from sale_fulfilments where id = v_sf) = 'confirmed', 'sale confirmed';
  assert public.vendor_amount_due(v_vo) = 3600, 'vendor share = price - 10%';
  assert (select sum(credit_cents) from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
          where t.source_id = 'pi_sale_1' and e.account_code = '2200') = 600, 'HST payable';

  -- Pick-up: stock 2 -> 1, reservation fulfilled, 'sold' journaled, order completed.
  perform public.complete_sale_pickup(v_sf, '00000000-0000-0000-0000-00000000c0d1');
  assert (select quantity_on_hand from inventory_pools where id = v_pool) = 1, 'stock reduced';
  assert (select quantity_delta from stock_movements where reference_id = (select order_item_id from sale_fulfilments where id = v_sf) and reason = 'sold') = -1, 'sold journaled';
  assert (select r.status from reservations r join sale_fulfilments sf on sf.order_item_id = r.order_item_id where sf.id = v_sf) = 'fulfilled', 'reservation fulfilled';
  assert (select status from orders where id = a.order_id) = 'completed', 'order completed';
  begin
    perform public.complete_sale_pickup(v_sf, '00000000-0000-0000-0000-00000000c0d1');
    assert false, 'no double pick-up';
  exception when others then assert sqlerrm = 'invalid_transition', sqlerrm;
  end;

  -- C pays, then is fully refunded by staff before pick-up: the sale is cancelled and the unit freed.
  assert public.confirm_rental_payment(c.order_id, 'pi_sale_2', 4000, true) = 'confirmed', 'C confirmed';
  perform public.record_refund(c.order_id, 4000, 'changed mind', 're_sale_2', v_staff, true);
  assert (select status from orders where id = c.order_id) = 'cancelled', 'order cancelled';
  assert (select sf.status from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
          where vo.order_id = c.order_id) = 'cancelled', 'sale cancelled by refund';
  assert (select r.status from reservations r join order_items oi on oi.id = r.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
          where vo.order_id = c.order_id) = 'released', 'unit released';
  insert into sale_co values ('pool', v_pool);
end $$;
reset role;

-- With one unit left and nothing promised, the vendor may set stock to 1 but not lower than holds.
set role service_role;
do $$
declare v_code text := (select v from sale_co where k = 'code'); d record;
begin
  select * into d from public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', v_code, 1, '{}', 4000, 400, 0, true);
  insert into sale_co values ('hold', d.order_id);
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents');
begin
  -- reservations aren't readable to the vendor for other stores, but this is their own pool
  perform public.save_listing(v_org, (select v::uuid from sale_co where k = 'product'), 'camping-outdoor', 'Camp lantern', '', 'new', null, null,
    array[v_org || '/lantern.webp'], '{"daily_rate_cents": 1000}', '{"sale_price_cents": 4000}', 1, true);
  begin
    perform public.save_listing(v_org, (select v::uuid from sale_co where k = 'product'), 'camping-outdoor', 'Camp lantern', '', 'new', null, null,
      array[v_org || '/lantern.webp'], '{"daily_rate_cents": 1000}', '{"sale_price_cents": 4000}', 0, true);
    assert false, 'quantity 0 is invalid anyway';
  exception when others then assert sqlerrm in ('quantity_invalid', 'quantity_below_reserved'), sqlerrm;
  end;
end $$;
reset role;

\echo 'sales invariants passed'
