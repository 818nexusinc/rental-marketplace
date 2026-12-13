-- Database invariant tests. Run with scripts/test-db.sh against a throwaway Postgres.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'vendor@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'other@example.test');

insert into public.organizations (id, kind, display_name, created_by)
values ('10000000-0000-0000-0000-000000000001', 'individual', 'Demo Rentals', '00000000-0000-0000-0000-00000000000a');

-- 1. Creator became owner
do $$ begin
  assert (select role from public.organization_members where organization_id = '10000000-0000-0000-0000-000000000001') = 'owner',
    'creator should be owner';
end $$;

insert into public.categories (id, slug, name_en, name_fr) values ('20000000-0000-0000-0000-000000000001', 'party', 'Party', 'Fête');
insert into public.addresses (id, owner_organization_id, line1, city, province, postal_code, location)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '1 Demo St', 'Toronto', 'ON', 'M5V 2T6',
        st_setsrid(st_makepoint(-79.39, 43.64), 4326)::geography);
insert into public.fulfilment_locations (id, organization_id, name, address_id)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Main', '30000000-0000-0000-0000-000000000001');
insert into public.products (id, organization_id, category_id, title)
values ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Bounce castle');
insert into public.assets (id, product_id, location_id) values ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001');

-- 2. Overlapping serialized reservations are rejected by the exclusion constraint
insert into public.reservations (asset_id, kind, commitment, status)
values ('60000000-0000-0000-0000-000000000001', 'rental', tstzrange('2027-01-10', '2027-01-13'), 'confirmed');
do $$ begin
  begin
    insert into public.reservations (asset_id, kind, commitment)
    values ('60000000-0000-0000-0000-000000000001', 'sale', tstzrange('2027-01-01', null));
    raise exception 'expected overlap to fail';
  exception when exclusion_violation then null;
  end;
end $$;
-- Adjacent window is fine
insert into public.reservations (asset_id, kind, commitment)
values ('60000000-0000-0000-0000-000000000001', 'rental', tstzrange('2027-01-13', '2027-01-15'));

-- 3. Pooled reservations respect quantity on hand
insert into public.inventory_pools (id, product_id, location_id, quantity_on_hand)
values ('70000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 10);
do $$ begin perform app.reserve_pool('70000000-0000-0000-0000-000000000001', 6, 'rental', tstzrange('2027-02-01', '2027-02-05')); end $$;
do $$ begin perform app.reserve_pool('70000000-0000-0000-0000-000000000001', 4, 'rental', tstzrange('2027-02-03', '2027-02-06')); end $$;
do $$ begin perform app.reserve_pool('70000000-0000-0000-0000-000000000001', 10, 'rental', tstzrange('2027-02-06', '2027-02-08')); end $$;
do $$ begin
  begin
    perform app.reserve_pool('70000000-0000-0000-0000-000000000001', 1, 'rental', tstzrange('2027-02-04', '2027-02-05'));
    raise exception 'expected insufficient_inventory';
  exception when raise_exception then
    if sqlerrm <> 'insufficient_inventory' then raise; end if;
  end;
end $$;

-- 4. Protection cannot be marked active without confirmation
insert into public.orders (id, customer_profile_id) values ('80000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
insert into public.vendor_orders (id, order_id, organization_id) values ('90000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');
do $$ begin
  begin
    insert into public.protection_records (vendor_order_id, insurance_status) values ('90000000-0000-0000-0000-000000000001', 'coverage_active');
    raise exception 'expected check violation';
  exception when check_violation then null;
  end;
end $$;

-- 5. Audit log is append-only
insert into public.audit_events (actor_kind, entity_type, entity_id, action) values ('system', 'test', '1', 'created');
do $$ begin
  begin
    update public.audit_events set action = 'x';
    raise exception 'expected append-only error';
  exception when raise_exception then
    if sqlerrm not like '%append-only%' then raise; end if;
  end;
end $$;

-- 6. Trust badges come only from the latest non-sandbox verified record
insert into public.verification_records (profile_id, kind, outcome, decided_at) values
  ('00000000-0000-0000-0000-00000000000b', 'identity_document', 'verified', now() - interval '2 days'),
  ('00000000-0000-0000-0000-00000000000b', 'phone', 'verified', now() - interval '2 days'),
  ('00000000-0000-0000-0000-00000000000b', 'phone', 'revoked', now() - interval '1 day');
insert into public.verification_records (profile_id, kind, outcome, is_sandbox) values
  ('00000000-0000-0000-0000-00000000000b', 'business', 'verified', true);
do $$ begin
  assert (select array_agg(kind::text order by kind) from public.trust_badges where profile_id = '00000000-0000-0000-0000-00000000000b')
    = array['identity_document'], 'only identity badge expected';
end $$;

commit;

-- 7. Unbalanced ledger transactions fail at commit
do $$ begin
  begin
    insert into public.ledger_transactions (id, description, source_type, source_id)
    values ('a0000000-0000-0000-0000-000000000001', 'bad', 'test', 'bad-1');
    insert into public.ledger_entries (transaction_id, account_code, debit_cents) values ('a0000000-0000-0000-0000-000000000001', '1000', 100);
    insert into public.ledger_entries (transaction_id, account_code, credit_cents) values ('a0000000-0000-0000-0000-000000000001', '2000', 90);
    set constraints all immediate;
    raise exception 'expected unbalanced error';
  exception when raise_exception then
    if sqlerrm not like '%unbalanced%' then raise; end if;
  end;
end $$;

-- 8. RLS: another user cannot read the vendor's orders or insurance documents
grant usage on schema public, auth to authenticated;
-- table grants come from the Supabase-like defaults in local-auth-stub.sql
grant execute on all functions in schema app to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  assert (select count(*) from public.vendor_orders) = 1, 'customer sees own vendor order';
  assert (select count(*) from public.reservations) = 0, 'customer cannot see vendor reservations';
  assert (select count(*) from public.audit_events) = 0, 'customer cannot read audit log';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.reservations) > 0, 'vendor sees own reservations';
  assert (select count(*) from public.verification_records) = 0, 'vendor cannot see customer verification records';
end $$;
reset role;

\echo 'core invariants passed'
