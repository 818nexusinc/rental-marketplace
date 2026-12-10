-- Privacy hardening: no direct profile/store writes from browsers, private store columns hidden,
-- every other store column still readable, and order addresses reduced only when approved.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000d5001', 'priv@privacy.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000d5001', 'Pat Private')
on conflict (id) do update set display_name = excluded.display_name;
insert into public.organizations (id, kind, display_name, legal_name, created_by, status, stripe_account_id)
values ('00000000-0000-0000-0000-0000000d50f0', 'sole_proprietor', 'Pat''s Things', 'Patricia Q. Private', '00000000-0000-0000-0000-0000000d5001', 'active', 'acct_private');

-- Every organizations column is either public or deliberately private (catches new columns).
do $$
declare missing text;
begin
  select string_agg(column_name, ', ') into missing from information_schema.columns
  where table_schema = 'public' and table_name = 'organizations'
    and column_name not in ('legal_name', 'created_by', 'stripe_account_id')
    and not has_column_privilege('anon', 'public.organizations', column_name, 'SELECT');
  assert missing is null, 'organizations columns not granted to anon: ' || missing;
  assert not has_column_privilege('anon', 'public.organizations', 'legal_name', 'SELECT'), 'legal_name hidden';
  assert not has_column_privilege('authenticated', 'public.organizations', 'stripe_account_id', 'SELECT'), 'stripe id hidden';
  assert not has_table_privilege('authenticated', 'public.organizations', 'UPDATE'), 'no direct store update';
  assert not has_table_privilege('authenticated', 'public.profiles', 'UPDATE'), 'no direct profile update';
end $$;

set role anon;
do $$ begin
  assert (select display_name from public.organizations where id = '00000000-0000-0000-0000-0000000d50f0') = 'Pat''s Things', 'public name readable';
  begin
    perform legal_name from public.organizations limit 1;
    assert false, 'legal name readable';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d5001', false);
do $$ begin
  begin
    update public.profiles set phone_e164 = '+15065550199' where id = '00000000-0000-0000-0000-0000000d5001';
    assert false, 'profile writable';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.organizations set payouts_enabled = true where id = '00000000-0000-0000-0000-0000000d50f0';
    assert false, 'store writable';
  exception when insufficient_privilege then null;
  end;
  -- the supported path still works
  perform public.set_preferred_locale('fr-CA');
end $$;
reset role;
do $$ begin
  assert (select preferred_locale from profiles where id = '00000000-0000-0000-0000-0000000d5001') = 'fr-CA', 'locale via function';
end $$;

-- Order addresses: an old closed order is reduced only when the policy is approved.
insert into address_snapshots (id, data) values
  ('00000000-0000-0000-0000-0000000d5a01', '{"line1":"12 Elm St","line2":"Apt 3","city":"Riverview","province":"NB","postal_code":"E1B 2C3","country":"CA"}'),
  ('00000000-0000-0000-0000-0000000d5a02', '{"line1":"9 Oak Ave","city":"Moncton","province":"NB","postal_code":"E1C 1A1","country":"CA"}');
insert into orders (id, order_number, customer_profile_id, status, subtotal_cents, total_charged_cents, billing_address_snapshot_id, updated_at)
values ('00000000-0000-0000-0000-0000000d5b01', 'RM-D5B01D5B01', '00000000-0000-0000-0000-0000000d5001', 'completed', 100, 100, '00000000-0000-0000-0000-0000000d5a01', now() - interval '200 days'),
       ('00000000-0000-0000-0000-0000000d5b02', 'RM-D5B02D5B02', '00000000-0000-0000-0000-0000000d5001', 'confirmed', 100, 100, '00000000-0000-0000-0000-0000000d5a02', now() - interval '200 days');

do $$ begin
  begin
    update address_snapshots set data = '{"redacted":true}', location = null where id = '00000000-0000-0000-0000-0000000d5a01';
    assert false, 'snapshot editable outside retention';
  exception when others then assert sqlerrm = 'append_only', sqlerrm;
  end;
end $$;

set role service_role;
do $$ begin
  assert (select due from public.run_retention(true) where data_kind = 'order_addresses') = 1, 'one due';
  assert (select removed from public.run_retention(true) where data_kind = 'order_addresses') = 0, 'not applied while off';
end $$;
reset role;
update retention_policies set enabled = true, approved_by = '00000000-0000-0000-0000-0000000d5001', approved_at = now() where data_kind = 'order_addresses';
set role service_role;
do $$ begin
  assert (select removed from public.run_retention(true) where data_kind = 'order_addresses') = 1, 'applied';
end $$;
reset role;
do $$ begin
  assert (select data from address_snapshots where id = '00000000-0000-0000-0000-0000000d5a01')
    = '{"redacted":true,"city":"Riverview","province":"NB","postal_prefix":"E1B","country":"CA"}'::jsonb, 'reduced to area';
  assert (select data ->> 'line1' from address_snapshots where id = '00000000-0000-0000-0000-0000000d5a02') = '9 Oak Ave', 'open order kept';
  begin
    delete from address_snapshots where id = '00000000-0000-0000-0000-0000000d5a01';
    assert false, 'deletable';
  exception when others then assert sqlerrm = 'append_only', sqlerrm;
  end;
end $$;
update retention_policies set enabled = false, approved_by = null, approved_at = null where data_kind = 'order_addresses';

select 'privacy hardening invariants passed';
