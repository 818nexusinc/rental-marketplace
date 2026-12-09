-- Home address: validated and normalised, private to the person and staff, records an "address"
-- verification (declared), survives an ID check, and shows as "declared" to the customer's stores.
\set ON_ERROR_STOP on

do $$ begin
  assert app.normalize_postal_code('e1a1b1') = 'E1A 1B1', 'normalise';
  assert app.normalize_postal_code(' E1A 1B1 ') = 'E1A 1B1', 'spaces';
  assert app.normalize_postal_code('D1A 1B1') is null, 'D is never a first letter';
  assert app.normalize_postal_code('12345') is null, 'US zip';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0e9', false);
do $$ begin
  begin
    perform public.save_home_address('12 Main St', null, 'Moncton', 'XX', 'E1A 1B1');
    assert false, 'province';
  exception when others then assert sqlerrm = 'invalid_province', sqlerrm;
  end;
  begin
    perform public.save_home_address('12 Main St', null, 'Moncton', 'NB', '90210');
    assert false, 'postal';
  exception when others then assert sqlerrm = 'invalid_postal_code', sqlerrm;
  end;
  perform public.save_home_address(' 12 Main St ', '', 'Moncton', 'nb', 'e1c4b2');
  assert (select postal_code || '|' || province || '|' || coalesce(line2, '-') from customer_home_addresses where profile_id = auth.uid()) = 'E1C 4B2|NB|-', 'normalised';
  perform public.save_home_address('14 Main St', 'Apt 2', 'Moncton', 'NB', 'E1C 4B2');
  assert (select line1 from customer_home_addresses where profile_id = auth.uid()) = '14 Main St', 'updated';
end $$;
-- Someone else can't read it.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from customer_home_addresses where profile_id = '00000000-0000-0000-0000-00000000c0e9') = 0, 'private';
end $$;
reset role;

do $$ begin
  assert 'address' = any (public.customer_verified_kinds('00000000-0000-0000-0000-00000000c0e9', false)), 'address step met';
  assert app.address_source('00000000-0000-0000-0000-00000000c0e9') = 'declared', 'declared';
end $$;

-- A live ID check keeps the declared address (and adds the ID).
set role service_role;
do $$ begin
  perform public.record_identity_check('00000000-0000-0000-0000-00000000c0e9', 'vs_test_addr', 'verified',
    '{"age_over_18": true, "address_province": "NB", "address_country": "CA"}', false);
end $$;
reset role;
do $$ begin
  assert (select count(*) from verification_records where profile_id = '00000000-0000-0000-0000-00000000c0e9' and kind = 'address'
          and outcome = 'verified' and evidence_summary ->> 'source' = 'customer_declared') >= 1, 'declared address kept';
  assert 'identity_document' = any (public.customer_verified_kinds('00000000-0000-0000-0000-00000000c0e9', false)), 'id recorded';
end $$;

-- Stores see where the address came from (latest record: from the ID now).
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare p record;
begin
  select * into p from public.customer_passports((select id from organizations where handle = 'moncton-tents'),
    array[(select order_number from orders where customer_profile_id = '00000000-0000-0000-0000-00000000c0e9' order by created_at limit 1)]);
  assert p.address_source in ('document', 'declared'), format('%s', p);
end $$;
reset role;

select 'home address invariants passed';
