-- 0047_staff_role_admin.sql
-- Super admins grant and revoke platform staff roles from the staff console instead of SQL.
-- Server-side only (service role), with the actor's role checked here. The last super admin
-- can't remove their own super_admin role. Every change is audited and keeps who granted it.

create or replace function public.staff_directory(p_actor uuid)
returns table (profile_id uuid, display_name text, email text, roles text[], granted_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not exists (select 1 from staff_roles x where x.profile_id = p_actor and x.role = 'super_admin') then raise exception 'not_authorized'; end if;
  return query
    select s.profile_id, p.display_name, u.email::text, array_agg(s.role::text order by s.role), min(s.granted_at)
    from staff_roles s join profiles p on p.id = s.profile_id left join auth.users u on u.id = s.profile_id
    group by s.profile_id, p.display_name, u.email order by p.display_name;
end $$;
revoke execute on function public.staff_directory(uuid) from public, anon, authenticated;
grant execute on function public.staff_directory(uuid) to service_role;

create or replace function public.grant_staff_role(p_actor uuid, p_email text, p_role public.staff_role)
returns uuid
language plpgsql security definer set search_path = public, auth as $$
declare v_profile uuid;
begin
  if not exists (select 1 from staff_roles where profile_id = p_actor and role = 'super_admin') then raise exception 'not_authorized'; end if;
  select u.id into v_profile from auth.users u join profiles p on p.id = u.id
  where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null;
  if v_profile is null then raise exception 'no_such_account'; end if;
  insert into staff_roles (profile_id, role, granted_by) values (v_profile, p_role, p_actor)
  on conflict (profile_id, role) do nothing;
  update profiles set is_platform_staff = true where id = v_profile;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (p_actor, 'staff', 'staff_role', v_profile::text, 'granted', jsonb_build_object('role', p_role));
  return v_profile;
end $$;
revoke execute on function public.grant_staff_role(uuid, text, public.staff_role) from public, anon, authenticated;
grant execute on function public.grant_staff_role(uuid, text, public.staff_role) to service_role;

create or replace function public.revoke_staff_role(p_actor uuid, p_profile uuid, p_role public.staff_role)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles where profile_id = p_actor and role = 'super_admin') then raise exception 'not_authorized'; end if;
  if p_role = 'super_admin' and (select count(*) from staff_roles where role = 'super_admin') <= 1 then raise exception 'last_super_admin'; end if;
  delete from staff_roles where profile_id = p_profile and role = p_role;
  if not found then raise exception 'not_found'; end if;
  update profiles set is_platform_staff = exists (select 1 from staff_roles where profile_id = p_profile) where id = p_profile;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, before_state)
  values (p_actor, 'staff', 'staff_role', p_profile::text, 'revoked', jsonb_build_object('role', p_role));
end $$;
revoke execute on function public.revoke_staff_role(uuid, uuid, public.staff_role) from public, anon, authenticated;
grant execute on function public.revoke_staff_role(uuid, uuid, public.staff_role) to service_role;
