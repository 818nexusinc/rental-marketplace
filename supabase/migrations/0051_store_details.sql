-- 0051_store_details.sql
-- Owners and managers edit the store's name, its public bio (shown on the store page), and the pick-up
-- address (spec §76-77). A changed address goes back to "not on the map" so it is geocoded
-- again; past orders keep their own address snapshots. Same open-region rule as sign-up.

create or replace function public.update_store_details(
  p_org uuid, p_display_name text, p_bio text, p_line1 text, p_line2 text, p_city text, p_postal_code text
) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_addr uuid; v_old record; v_postal text := upper(regexp_replace(coalesce(p_postal_code, ''), '\s', '', 'g')); v_moved boolean := false;
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if length(trim(coalesce(p_display_name, ''))) < 2 or length(trim(p_display_name)) > 80 then raise exception 'display_name_required'; end if;
  if v_postal !~ '^E[0-9][A-Z][0-9][A-Z][0-9]$' then raise exception 'region_not_open'; end if;
  if length(trim(coalesce(p_line1, ''))) < 3 or length(trim(coalesce(p_city, ''))) < 2 then raise exception 'address_required'; end if;
  v_postal := substr(v_postal, 1, 3) || ' ' || substr(v_postal, 4, 3);

  update organizations set display_name = trim(p_display_name), bio = nullif(left(trim(coalesce(p_bio, '')), 500), '') where id = p_org;

  select a.id, a.line1, a.line2, a.city, a.postal_code into v_old
  from fulfilment_locations fl join addresses a on a.id = fl.address_id
  where fl.organization_id = p_org and fl.is_active order by fl.created_at limit 1;
  if v_old.id is not null and (v_old.line1, coalesce(v_old.line2, ''), v_old.city, replace(v_old.postal_code, ' ', ''))
     is distinct from (trim(p_line1), trim(coalesce(p_line2, '')), trim(p_city), replace(v_postal, ' ', '')) then
    update addresses set line1 = trim(p_line1), line2 = nullif(trim(coalesce(p_line2, '')), ''), city = trim(p_city), postal_code = v_postal,
      location = null, validation_status = 'unvalidated', validation_provider_ref = null
    where id = v_old.id;
    v_moved := true;
  end if;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'organization', p_org::text, 'details_updated', jsonb_build_object('address_changed', v_moved));
  return v_moved;
end $$;
revoke execute on function public.update_store_details(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_store_details(uuid, text, text, text, text, text, text) to authenticated;
