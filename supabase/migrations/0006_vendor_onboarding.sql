-- 0006_vendor_onboarding.sql
-- Atomic vendor onboarding, protection of platform-controlled organization fields, and
-- recording email confirmation as a verification record.

-- ---------------------------------------------------------------------------
-- Vendors may edit their profile fields, never status, payouts or Stripe linkage.
-- ---------------------------------------------------------------------------

create or replace function app.guard_organization_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') or app.has_staff_role('{admin,super_admin}') then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.payouts_enabled is distinct from old.payouts_enabled
     or new.stripe_account_id is distinct from old.stripe_account_id
     or new.kind is distinct from old.kind
     or new.created_by is distinct from old.created_by
     or new.is_demo is distinct from old.is_demo then
    raise exception 'protected_field' using errcode = '42501',
      detail = 'status, payouts, Stripe account, organization kind and creator are platform-controlled';
  end if;
  return new;
end $$;

create trigger organizations_guard_fields before update on public.organizations
  for each row execute function app.guard_organization_fields();

-- Direct inserts are replaced by create_vendor_organization below.
drop policy if exists organizations_create on public.organizations;

-- ---------------------------------------------------------------------------
-- Onboarding: organization + owner membership + pickup address + fulfilment location, in one
-- transaction. Exposed to signed-in users via PostgREST RPC.
-- ---------------------------------------------------------------------------

create or replace function public.create_vendor_organization(
  p_kind public.organization_kind,
  p_display_name text,
  p_legal_name text,
  p_handle text,
  p_business_models public.business_model[],
  p_line1 text,
  p_line2 text,
  p_city text,
  p_province char(2),
  p_postal_code text,
  p_offers_local_delivery boolean default false,
  p_delivery_radius_km numeric default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_address uuid;
  v_postal text := upper(regexp_replace(coalesce(p_postal_code, ''), '\s', '', 'g'));
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from public.market_regions where province = p_province and is_open) then
    raise exception 'region_not_open' using errcode = 'P0001', detail = p_province;
  end if;
  if length(trim(coalesce(p_display_name, ''))) < 2 then
    raise exception 'display_name_required' using errcode = 'P0001';
  end if;
  if p_kind <> 'individual' and length(trim(coalesce(p_legal_name, ''))) < 2 then
    raise exception 'legal_name_required' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.organizations where handle = p_handle) then
    raise exception 'handle_taken' using errcode = 'P0001';
  end if;
  if (select count(*) from public.organization_members where profile_id = v_user and role = 'owner') >= 3 then
    raise exception 'too_many_organizations' using errcode = 'P0001';
  end if;

  insert into public.organizations (kind, display_name, legal_name, handle, business_models, created_by, status)
  values (
    p_kind,
    trim(p_display_name),
    case when p_kind = 'individual' then null else trim(p_legal_name) end,
    p_handle,
    coalesce(nullif(p_business_models, '{}'), '{rental}'),
    v_user,
    -- Storefronts go live for sharing right away. Checkout stays off until payouts_enabled,
    -- which only the Stripe Connect webhook can set.
    'active'
  )
  returning id into v_org;

  insert into public.addresses (owner_organization_id, label, line1, line2, city, province, postal_code)
  values (v_org, 'Pickup', trim(p_line1), nullif(trim(coalesce(p_line2, '')), ''), trim(p_city), p_province,
          substr(v_postal, 1, 3) || ' ' || substr(v_postal, 4, 3))
  returning id into v_address;

  insert into public.fulfilment_locations (organization_id, name, address_id, time_zone, offers_pickup, offers_local_delivery, delivery_radius_km)
  values (v_org, 'Main pickup', v_address,
          case when p_province in ('NB', 'NS', 'PE') then 'America/Moncton' when p_province = 'NL' then 'America/St_Johns' else 'America/Toronto' end,
          true, coalesce(p_offers_local_delivery, false),
          case when p_offers_local_delivery then p_delivery_radius_km end);

  insert into public.audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (v_user, 'user', v_org, 'organization', v_org::text, 'vendor_onboarded',
          jsonb_build_object('kind', p_kind, 'handle', p_handle, 'province', p_province));

  return v_org;
end $$;

revoke all on function public.create_vendor_organization from public, anon;
grant execute on function public.create_vendor_organization to authenticated;

-- ---------------------------------------------------------------------------
-- Email confirmation becomes a verification record (feeds Trust Passport level 1).
-- ---------------------------------------------------------------------------

create or replace function app.record_email_verification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null and (tg_op = 'INSERT' or old.email_confirmed_at is null) then
    insert into public.verification_records (profile_id, kind, outcome, evidence_summary)
    values (new.id, 'email', 'verified', jsonb_build_object('source', 'supabase_auth'));
  end if;
  return new;
end $$;

-- Fires after on_auth_user_created (alphabetical), so the profile row already exists.
create trigger on_auth_user_email_confirmed after insert or update of email_confirmed_at on auth.users
  for each row execute function app.record_email_verification();

-- ---------------------------------------------------------------------------
-- Terms acceptance from the sign-up form (draft terms until legal approval).
-- ---------------------------------------------------------------------------

create or replace function app.accept_terms_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ? 'terms_version' then
    update public.profiles
       set terms_accepted_version = new.raw_user_meta_data ->> 'terms_version',
           terms_accepted_at = now(),
           preferred_locale = case when new.raw_user_meta_data ->> 'locale' = 'fr-CA' then 'fr-CA' else preferred_locale end
     where id = new.id;
  end if;
  return new;
end $$;

create trigger on_auth_user_created_terms after insert on auth.users
  for each row execute function app.accept_terms_on_signup();
