-- Sign-up side effects and vendor onboarding.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'vendor@example.test', '{"display_name":"Dana","terms_version":"draft-2026-12","locale":"fr-CA"}');

do $$ begin
  assert (select terms_accepted_version from public.profiles where id = '00000000-0000-0000-0000-0000000000d1') = 'draft-2026-12', 'terms recorded';
  assert (select preferred_locale from public.profiles where id = '00000000-0000-0000-0000-0000000000d1') = 'fr-CA', 'locale recorded';
  assert not exists (select 1 from public.trust_badges where profile_id = '00000000-0000-0000-0000-0000000000d1'), 'no badge before confirmation';
end $$;

update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
do $$ begin
  assert exists (select 1 from public.trust_badges where profile_id = '00000000-0000-0000-0000-0000000000d1' and kind = 'email'), 'email badge after confirmation';
end $$;

grant usage on schema public, auth to authenticated;
-- table grants come from the Supabase-like defaults in local-auth-stub.sql
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);

do $$
declare v_org uuid;
begin
  v_org := public.create_vendor_organization('individual', 'Dieppe Tools', null, 'dieppe-tools', '{rental,retail}',
    '12 Rue Champlain', null, 'Dieppe', 'NB', 'e1a 1n4', true, 25);
  assert (select status from public.organizations where id = v_org) = 'active', 'storefront active';
  assert (select payouts_enabled from public.organizations where id = v_org) = false, 'no payouts yet';
  assert (select postal_code from public.addresses where owner_organization_id = v_org) = 'E1A 1N4', 'postal normalized';
  assert (select time_zone from public.fulfilment_locations where organization_id = v_org) = 'America/Moncton', 'Atlantic time';
  assert (select role from public.organization_members where organization_id = v_org) = 'owner', 'owner membership';

  -- Closed region and duplicate handle are refused
  begin
    perform public.create_vendor_organization('individual', 'Toronto Tools', null, 'to-tools', '{rental}', '1 King St', null, 'Toronto', 'ON', 'M5V 2T6');
    raise exception 'expected region_not_open';
  exception when raise_exception then if sqlerrm <> 'region_not_open' then raise; end if;
  end;
  begin
    perform public.create_vendor_organization('individual', 'Other', null, 'dieppe-tools', '{rental}', '1 Main', null, 'Moncton', 'NB', 'E1C 1A1');
    raise exception 'expected handle_taken';
  exception when raise_exception then if sqlerrm <> 'handle_taken' then raise; end if;
  end;
  begin
    perform public.create_vendor_organization('incorporated', 'Big Co', '', 'big-co', '{retail}', '1 Main', null, 'Moncton', 'NB', 'E1C 1A1');
    raise exception 'expected legal_name_required';
  exception when raise_exception then if sqlerrm <> 'legal_name_required' then raise; end if;
  end;

  -- Browsers can't write stores directly (0060): details change through update_store_details,
  -- and platform-controlled fields not at all.
  begin
    update public.organizations set bio = 'Tools for every job' where id = v_org;
    raise exception 'expected direct update refused';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.organizations set payouts_enabled = true where id = v_org;
    raise exception 'expected protected_field';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Another user cannot edit this vendor
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  begin
    update public.organizations set bio = 'hijacked' where handle = 'dieppe-tools';
    raise exception 'expected refused';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select bio from public.organizations where handle = 'dieppe-tools') is distinct from 'hijacked', 'other user cannot edit';
end $$;

\echo 'onboarding invariants passed'
