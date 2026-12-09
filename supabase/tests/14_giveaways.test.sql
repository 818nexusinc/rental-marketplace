-- Giveaways: free sale offers claimed without payment, one per person per item, released or picked up.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0d4', 'claimer3@example.test');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
create temp table give_co (k text primary key, v text);
grant all on give_co to authenticated, service_role;
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  -- A giveaway can't also be for rent.
  begin
    perform public.save_listing(v_org, null, 'camping-outdoor', 'Old tent', '', 'good', null, null,
      array[v_org || '/tent.webp'], '{"daily_rate_cents": 1000}', '{"sale_price_cents": 0}', 1, true);
    assert false, 'giveaway with rent';
  exception when others then assert sqlerrm = 'giveaway_not_rentable', sqlerrm;
  end;
  begin
    perform public.save_listing(v_org, null, 'camping-outdoor', 'Old tent', '', 'good', null, null,
      array[v_org || '/tent.webp'], null, '{"sale_price_cents": -1}', 1, true);
    assert false, 'negative price';
  exception when others then assert sqlerrm = 'sale_price_required', sqlerrm;
  end;
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Old tent', '', 'good', null, null,
    array[v_org || '/tent.webp'], null, '{"sale_price_cents": 0}', 2, true);
  insert into give_co values ('code', r.share_code), ('product', r.product_id);
  for i in 1..3 loop
    select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Free item ' || i, '', 'good', null, null,
      array[v_org || '/x.webp'], null, '{"sale_price_cents": 0}', 1, true);
    insert into give_co values ('code' || i, r.share_code);
  end loop;
end $$;

-- Customers cannot claim directly; the server does it after its checks.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d2', (select v from give_co where k = 'code'));
  assert false, 'authenticated must not claim directly';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
do $$
declare
  v_code text := (select v from give_co where k = 'code');
  a record; b record; v_sf uuid; v_pool uuid;
begin
  v_pool := (select id from inventory_pools where product_id = (select v::uuid from give_co where k = 'product'));
  begin
    perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d1', v_code);
    assert false, 'giver cannot claim own item';
  exception when others then assert sqlerrm = 'own_listing', sqlerrm;
  end;
  -- Paid checkout refuses a free item.
  begin
    perform public.create_sale_order('00000000-0000-0000-0000-00000000c0d2', v_code, 1, '{}', 0, 0, 0, true);
    assert false, 'no paid order for a giveaway';
  exception when others then assert sqlerrm = 'invalid_amounts', sqlerrm;
  end;

  select * into a from public.claim_giveaway('00000000-0000-0000-0000-00000000c0d2', v_code, '{"title":"Old tent"}');
  assert (select status from orders where id = a.order_id) = 'confirmed', 'claim confirmed without payment';
  assert (select total_charged_cents from orders where id = a.order_id) = 0, 'free';
  assert not exists (select 1 from ledger_transactions t where t.source_id = a.order_id::text), 'no money moves';
  assert public.listing_sale_stock(v_code) = 1, 'one unit left';
  begin
    perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d2', v_code);
    assert false, 'one claim per item';
  exception when others then assert sqlerrm = 'already_claimed', sqlerrm;
  end;

  select * into b from public.claim_giveaway('00000000-0000-0000-0000-00000000c0d3', v_code);
  assert public.listing_sale_stock(v_code) = 0, 'all claimed';
  begin
    perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d4', v_code);
    assert false, 'none left';
  exception when others then assert sqlerrm in ('insufficient_inventory', 'listing_unavailable'), sqlerrm;
  end;

  -- B is a no-show: the giver releases it and the unit is free again.
  select sf.id into v_sf from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = b.order_id;
  perform public.release_giveaway_claim(v_sf, '00000000-0000-0000-0000-00000000c0d1', 'no-show');
  assert (select status from orders where id = b.order_id) = 'cancelled', 'order cancelled';
  assert (select status from sale_fulfilments where id = v_sf) = 'cancelled', 'claim cancelled';
  assert public.listing_sale_stock(v_code) = 1, 'unit back';
  begin
    perform public.release_giveaway_claim(v_sf, '00000000-0000-0000-0000-00000000c0d1');
    assert false, 'release twice';
  exception when others then assert sqlerrm = 'invalid_transition', sqlerrm;
  end;

  -- A picks up: stock 2 -> 1, order completed.
  select sf.id into v_sf from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = a.order_id;
  perform public.complete_sale_pickup(v_sf, '00000000-0000-0000-0000-00000000c0d1');
  assert (select quantity_on_hand from inventory_pools where id = v_pool) = 1, 'stock down';
  assert (select status from orders where id = a.order_id) = 'completed', 'completed';
  assert public.vendor_amount_due((select vendor_order_id from order_items oi join sale_fulfilments sf on sf.order_item_id = oi.id where sf.id = v_sf)) = 0, 'nothing to pay';

  -- At most 3 open claims per person: C claims 3 items, the 4th is refused.
  perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d3', (select v from give_co where k = 'code1'));
  perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d3', (select v from give_co where k = 'code2'));
  -- (C's earlier claim on the tent was released, so it doesn't count.)
  perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d3', (select v from give_co where k = 'code3'));
  begin
    perform public.claim_giveaway('00000000-0000-0000-0000-00000000c0d3', v_code);
    assert false, 'fourth open claim';
  exception when others then assert sqlerrm = 'too_many_claims', sqlerrm;
  end;
end $$;
reset role;

\echo 'giveaway invariants passed'
