-- Rental checkout: hold + pending order, confirm once with a balanced ledger, cancel frees dates.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0d1', 'vendor-co@example.test'),
  ('00000000-0000-0000-0000-00000000c0d2', 'renter@example.test'),
  ('00000000-0000-0000-0000-00000000c0d3', 'renter2@example.test');

grant usage on schema public, auth, storage to authenticated;
-- table grants come from the Supabase-like defaults in local-auth-stub.sql
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
create temp table co (k text primary key, v text);
grant all on co to authenticated, service_role;
do $$
declare v_org uuid; r record;
begin
  v_org := public.create_vendor_organization('individual', 'Moncton Tents', null, 'moncton-tents', '{rental}',
    '9 Main St', null, 'Moncton', 'NB', 'E1C 1B9');
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Canopy tent', '', 'good', null, null,
    array[v_org || '/tent.webp'], '{"daily_rate_cents": 5000, "deposit_cents": 10000}', null, 1, true);
  insert into co values ('org', v_org), ('code', r.share_code);
end $$;

-- Customers cannot call checkout functions themselves (prices come from the server only).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', (select v from co where k = 'code'),
    '2030-07-01', '2030-07-03', 1, '{}', 1, 0, 0, 0, true);
  assert false, 'authenticated must not create orders directly';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Not payable yet
do $$ begin
  perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', (select v from co where k = 'code'),
    '2030-07-01', '2030-07-03', 1, '{}', 10000, 10000, 1000, 0, true);
  assert false, 'vendor without payouts must be refused';
exception when others then assert sqlerrm = 'vendor_not_payable', sqlerrm;
end $$;

update public.organizations set stripe_account_id = 'acct_test_co', stripe_account_sandbox = true,
  payout_status = 'active', payouts_enabled = true where id = (select v::uuid from co where k = 'org');

set role service_role;
do $$
declare r record; v_code text := (select v from co where k = 'code');
begin
  begin
    perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d1', v_code, '2030-07-01', '2030-07-03', 1, '{}', 10000, 10000, 1000, 0, true);
    assert false, 'vendor cannot rent own item';
  exception when others then assert sqlerrm = 'own_listing', sqlerrm;
  end;
  begin
    perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, '2030-07-01', '2030-07-03', 1, '{}', 10000, 10000, 1000, 0, false);
    assert false, 'live order against a test account';
  exception when others then assert sqlerrm = 'vendor_not_payable', sqlerrm;
  end;

  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, '2030-07-01', '2030-07-03', 1,
    '{"rentalDays": 2}', 10000, 10000, 1000, 0, true);
  assert r.total_cents = 10000 and r.stripe_account_id = 'acct_test_co', 'order created';
  insert into co values ('order1', r.order_id);
  assert (select status from public.orders where id = r.order_id) = 'pending_payment', 'pending';
  assert (select insurance_status from public.protection_records pr join public.vendor_orders vo on vo.id = pr.vendor_order_id where vo.order_id = r.order_id) = 'unavailable', 'never implied insured';

  -- The only unit is held: a second renter is refused for overlapping dates
  begin
    perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-07-02', '2030-07-04', 1, '{}', 10000, 0, 1000, 0, true);
    assert false, 'double booking';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm;
  end;

  perform public.attach_checkout_session(r.order_id, 'cs_test_1');
  assert public.confirm_rental_payment(r.order_id, 'pi_test_1', 10000, true) = 'confirmed', 'confirmed';
  assert public.confirm_rental_payment(r.order_id, 'pi_test_1', 10000, true) = 'already_confirmed', 'idempotent';
  assert (select count(*) from public.ledger_transactions where source_id = 'pi_test_1') = 1, 'one posting';
  assert (select sum(credit_cents) from public.ledger_entries e join public.ledger_transactions t on t.id = e.transaction_id
          where t.source_id = 'pi_test_1' and e.account_code = '2000') = 9000, 'vendor owed 90%';
  assert (select sum(credit_cents) from public.ledger_entries e join public.ledger_transactions t on t.id = e.transaction_id
          where t.source_id = 'pi_test_1' and e.account_code = '4000') = 1000, 'commission 10%';
  assert (select status::text from public.rental_bookings rb join public.order_items oi on oi.id = rb.order_item_id
          join public.vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = r.order_id) = 'confirmed', 'booking confirmed';
  assert not public.cancel_unpaid_order(r.order_id, 'test'), 'paid order cannot be cancelled as unpaid';

  -- Abandoned checkout frees the dates
  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-08-01', '2030-08-02', 1, '{}', 5000, 10000, 500, 0, true);
  assert public.cancel_unpaid_order(r.order_id, 'checkout expired'), 'cancelled';
  perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-08-01', '2030-08-02', 1, '{}', 5000, 10000, 500, 0, true);
  -- Payment arriving for a cancelled order is flagged for refund, not confirmed
  assert public.confirm_rental_payment(r.order_id, 'pi_test_2', 5000, true) = 'needs_refund', 'flagged';
  assert exists (select 1 from public.exception_items where related_id = r.order_id::text and severity = 'high'), 'exception raised';

  -- A lapsed hold is re-reserved at payment time when the dates are still free
  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-10-01', '2030-10-03', 1, '{}', 10000, 0, 1000, 0, true, 0);
  assert public.confirm_rental_payment(r.order_id, 'pi_test_4', 10000, true) = 'confirmed', 'lapsed hold recovered';
  assert (select count(*) from public.reservations rs join public.order_items oi on oi.id = rs.order_item_id
          join public.vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = r.order_id and rs.status = 'confirmed') = 1, 'one confirmed unit';

  -- Wrong amount is flagged
  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-09-01', '2030-09-02', 1, '{}', 5000, 0, 500, 0, true);
  assert public.confirm_rental_payment(r.order_id, 'pi_test_3', 4000, true) = 'needs_refund', 'amount mismatch';
end $$;
reset role;

\echo 'checkout invariants passed'
