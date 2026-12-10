-- Cart: own rows only, 10 items max; orders paid together keep separate payments, ledger
-- postings and store balances; a refund on one leaves the other alone.
\set ON_ERROR_STOP on

-- Cart rows are private and capped at 10.
create temp table cc (k text primary key, v text);
grant all on cc to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ declare v_cart uuid; begin
  insert into carts (profile_id) values ('00000000-0000-0000-0000-00000000c0d2') returning id into v_cart;
  insert into cc values ('cart', v_cart::text);
  insert into cart_items (cart_id, offer_id, quantity)
  select v_cart, po.id, 1 from product_offers po join products p on p.id = po.product_id where p.status = 'published' and po.is_active limit 10;
  assert (select count(*) from public.my_cart()) = (select count(*) from cart_items where cart_id = v_cart), 'my_cart lists them';
  if (select count(*) from cart_items where cart_id = v_cart) = 10 then
    begin
      insert into cart_items (cart_id, offer_id) select v_cart, id from product_offers limit 1;
      assert false, 'eleventh';
    exception when others then assert sqlerrm in ('cart_full'), sqlerrm;
    end;
  end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d3', false);
do $$ begin
  assert (select count(*) from cart_items) = 0 and (select count(*) from public.my_cart()) = 0, 'private';
  begin
    insert into cart_items (cart_id, offer_id) select (select v::uuid from cc where k = 'cart'), po.id from product_offers po limit 1;
    assert false, 'into someone else''s cart';
  exception when insufficient_privilege then null;
            when others then assert sqlstate = '42501' or sqlerrm = 'cart_full', sqlerrm;
  end;
end $$;
reset role;

-- Two orders for the same listing (one store), paid by one payment intent.
create temp table ct (k text primary key, v text);
grant all on ct to service_role;
insert into ct select 'code', share_code from products where title = 'Camp lantern' limit 1;
update inventory_pools set quantity_on_hand = quantity_on_hand + 2 where product_id = (select id from products where title = 'Camp lantern' limit 1);

set role service_role;
do $$
declare a record; b record; g uuid := gen_random_uuid(); v_vo_a uuid; v_vo_b uuid; v_staff uuid := '00000000-0000-0000-0000-00000000c0f1';
begin
  select * into a from public.create_sale_order('00000000-0000-0000-0000-00000000c0d3', (select v from ct where k = 'code'), 1, '{}', 4000, 400, 0, true);
  select * into b from public.create_sale_order('00000000-0000-0000-0000-00000000c0d3', (select v from ct where k = 'code'), 1, '{}', 4000, 400, 0, true);
  begin
    perform public.set_checkout_group(array[a.order_id, b.order_id], g, '00000000-0000-0000-0000-00000000c0d2');
    assert false, 'wrong customer';
  exception when others then assert sqlerrm = 'group_mismatch', sqlerrm;
  end;
  assert public.set_checkout_group(array[a.order_id, b.order_id], g, '00000000-0000-0000-0000-00000000c0d3') = 2, 'grouped';
  assert (select count(*) from public.checkout_group_orders(g)) = 2, 'group listed for service role';

  assert public.confirm_rental_payment(a.order_id, 'pi_cart_1/' || a.order_number, 4000, true) = 'confirmed', 'a confirmed';
  assert public.confirm_rental_payment(b.order_id, 'pi_cart_1/' || b.order_number, 4000, true) = 'confirmed', 'b confirmed';
  assert public.confirm_rental_payment(a.order_id, 'pi_cart_1/' || a.order_number, 4000, true) = 'already_confirmed', 'idempotent';
  assert (select count(*) from payments where stripe_payment_intent_id like 'pi_cart_1/%') = 2, 'one payment row each';
  assert (select count(*) from ledger_transactions where source_id like 'pi_cart_1/%') = 2, 'one posting each';
  select vo.id into v_vo_a from vendor_orders vo where vo.order_id = a.order_id;
  select vo.id into v_vo_b from vendor_orders vo where vo.order_id = b.order_id;
  assert public.vendor_amount_due(v_vo_a) = 3600 and public.vendor_amount_due(v_vo_b) = 3600, 'balances stay per order';

  perform public.record_refund(a.order_id, 4000, 'changed mind', 're_cart_1', v_staff, true);
  assert public.vendor_amount_due(v_vo_a) = 0, 'refunded order owes nothing';
  assert public.vendor_amount_due(v_vo_b) = 3600, 'other order untouched';
  assert (select status from orders where id = b.order_id) = 'confirmed', 'other still confirmed';

  begin
    insert into payments (order_id, stripe_payment_intent_id, amount_cents, status, is_sandbox) values (b.order_id, 'pi bad', 1, 'succeeded', true);
    assert false, 'bad reference';
  exception when check_violation then null;
  end;
end $$;
reset role;

-- Ledger still balances.
do $$ begin
  assert not exists (select 1 from ledger_entries e group by e.transaction_id having sum(e.debit_cents) <> sum(e.credit_cents)), 'balanced';
end $$;
select 'cart invariants passed';
