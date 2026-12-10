-- 0063_quick_start_store.sql
-- Listing without setting up a store first (founder request 2026-12-10: "list without any hassle").
--
-- A person's first listing creates a personal store for them from just a postal code and town:
-- named after them as "First L." (no full name in public), a generated web address, and a pickup
-- area (no street address: customers never see the pickup street, and pickups are arranged in the
-- conversation). Street address and payouts are asked for later, when they matter. Businesses
-- still use create_vendor_organization for a full store.

create or replace function app.short_public_name(p_name text) returns text
language sql immutable as $$
  select case
    when p_name is null or length(trim(p_name)) < 2 then null
    when array_length(regexp_split_to_array(trim(p_name), '\s+'), 1) = 1 then initcap(trim(p_name))
    else initcap(split_part(trim(p_name), ' ', 1)) || ' ' ||
         upper(left((regexp_split_to_array(trim(p_name), '\s+'))[array_length(regexp_split_to_array(trim(p_name), '\s+'), 1)], 1)) || '.'
  end
$$;

create or replace function app.province_from_postal(p_postal text) returns char(2)
language sql immutable as $$
  select case upper(left(coalesce(p_postal, ''), 1))
    when 'A' then 'NL' when 'B' then 'NS' when 'C' then 'PE' when 'E' then 'NB'
    when 'G' then 'QC' when 'H' then 'QC' when 'J' then 'QC'
    when 'K' then 'ON' when 'L' then 'ON' when 'M' then 'ON' when 'N' then 'ON' when 'P' then 'ON'
    when 'R' then 'MB' when 'S' then 'SK' when 'T' then 'AB' when 'V' then 'BC'
    when 'X' then 'NT' when 'Y' then 'YT' end::char(2)
$$;

-- Returns the person's store: the one they already own (oldest), or a new personal one.
create or replace function public.quick_start_store(p_postal_code text, p_city text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_postal text := upper(regexp_replace(coalesce(p_postal_code, ''), '\s', '', 'g'));
  v_province char(2);
  v_name text;
  v_base text;
  v_handle text;
  v_address uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select m.organization_id into v_org from organization_members m join organizations o on o.id = m.organization_id
  where m.profile_id = v_user and m.role = 'owner' and o.status = 'active' order by m.created_at limit 1;
  if v_org is not null then return v_org; end if;

  if v_postal !~ '^[A-Z][0-9][A-Z][0-9][A-Z][0-9]$' then raise exception 'postal_code_invalid' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_city, ''))) < 2 then raise exception 'city_required' using errcode = 'P0001'; end if;
  v_province := app.province_from_postal(v_postal);
  if v_province is null or not exists (select 1 from market_regions where province = v_province and is_open) then
    raise exception 'region_not_open' using errcode = 'P0001', detail = coalesce(v_province, '?');
  end if;

  select app.short_public_name(display_name) into v_name from profiles where id = v_user;
  v_name := coalesce(v_name, 'Neighbour');

  v_base := trim(both '-' from regexp_replace(lower(app.unaccent_safe(v_name)), '[^a-z0-9]+', '-', 'g'));
  if length(v_base) < 2 then v_base := 'seller'; end if;
  loop
    v_handle := left(v_base, 20) || '-' || substr(md5(gen_random_uuid()::text), 1, 5);
    exit when not exists (select 1 from organizations where handle = v_handle);
  end loop;

  insert into organizations (kind, display_name, handle, business_models, created_by, status)
  values ('individual', v_name, v_handle, '{rental,retail}', v_user, 'active')
  returning id into v_org;

  -- No street yet: line1 stays empty until the person adds one (store details).
  insert into addresses (owner_organization_id, label, line1, city, province, postal_code)
  values (v_org, 'Pickup area', '', initcap(trim(p_city)), v_province, substr(v_postal, 1, 3) || ' ' || substr(v_postal, 4, 3))
  returning id into v_address;

  insert into fulfilment_locations (organization_id, name, address_id, time_zone, offers_pickup, offers_local_delivery)
  values (v_org, 'Pickup', v_address,
          case when v_province in ('NB', 'NS', 'PE') then 'America/Moncton' when v_province = 'NL' then 'America/St_Johns' else 'America/Toronto' end,
          true, false);

  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (v_user, 'user', v_org, 'organization', v_org::text, 'vendor_quick_started',
          jsonb_build_object('handle', v_handle, 'province', v_province));
  return v_org;
end $$;

-- Accents out of web addresses ("Zoé" -> "zoe") without needing the unaccent extension.
create or replace function app.unaccent_safe(p text) returns text
language sql immutable as $$
  select translate(coalesce(p, ''),
    'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ',
    'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY')
$$;

revoke all on function public.quick_start_store(text, text) from public, anon;
grant execute on function public.quick_start_store(text, text) to authenticated;

-- Whether a store still needs its street address (personal stores start without one).
create or replace function public.store_needs_street(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select app.is_org_member(p_org) and exists (
    select 1 from fulfilment_locations f join addresses a on a.id = f.address_id
    where f.organization_id = p_org and f.is_active and coalesce(trim(a.line1), '') = '')
$$;
grant execute on function public.store_needs_street(uuid) to authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 63 $$;
grant execute on function public.schema_version() to anon, authenticated, service_role;
