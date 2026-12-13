-- 0046_store_teams.sql
-- Store teams (spec §77 vendor workspace, §8 roles): the owner invites people by email with a
-- role (manager, staff, warehouse, delivery, finance), changes roles and removes members.
-- An invitation is a single-use link; only the token's hash is stored. It can be accepted
-- only by a signed-in person whose confirmed email matches the invitation, within 14 days.
-- Ownership never changes hands through invitations.

create table public.store_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  role public.org_role not null check (role <> 'owner'),
  token_hash text not null unique,
  invited_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id),
  revoked_at timestamptz
);
create unique index store_invitations_one_open on public.store_invitations (organization_id, email)
  where accepted_at is null and revoked_at is null;
alter table public.store_invitations enable row level security;
create policy store_invitations_owner_read on public.store_invitations for select
  using (app.is_org_member(organization_id, '{owner}'));
grant select on public.store_invitations to authenticated;
grant select, insert, update on public.store_invitations to service_role;

-- Members are managed through the functions below only (they keep at least one owner and
-- write the audit log); the broad owner policy from 0001 is narrowed to reading.
drop policy if exists members_manage on public.organization_members;

create or replace function app.token_hash(p_token text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- Owner invites someone. Returns the one-time token (shown once as a link).
create or replace function public.create_store_invitation(p_org uuid, p_email text, p_role public.org_role)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_email text := lower(trim(p_email)); v_token text;
begin
  if not app.is_org_member(p_org, '{owner}') then raise exception 'not_allowed'; end if;
  if p_role = 'owner' then raise exception 'role_not_allowed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if exists (select 1 from organization_members m join auth.users u on u.id = m.profile_id
             where m.organization_id = p_org and lower(u.email) = v_email) then raise exception 'already_member'; end if;
  if (select count(*) from store_invitations where organization_id = p_org and accepted_at is null and revoked_at is null and expires_at > now()) >= 20
    then raise exception 'too_many_invitations'; end if;
  if (select count(*) from organization_members where organization_id = p_org) >= 50 then raise exception 'team_full'; end if;
  -- A fresh invitation replaces an open one for the same address.
  update store_invitations set revoked_at = now()
  where organization_id = p_org and email = v_email and accepted_at is null and revoked_at is null;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into store_invitations (organization_id, email, role, token_hash, invited_by)
  values (p_org, v_email, p_role, app.token_hash(v_token), auth.uid());
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'store_invitation', v_email, 'invited', jsonb_build_object('role', p_role));
  return v_token;
end $$;
revoke execute on function public.create_store_invitation(uuid, text, public.org_role) from public, anon;
grant execute on function public.create_store_invitation(uuid, text, public.org_role) to authenticated;

create or replace function public.revoke_store_invitation(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organization_id into v_org from store_invitations where id = p_id and accepted_at is null and revoked_at is null;
  if v_org is null or not app.is_org_member(v_org, '{owner}') then raise exception 'not_allowed'; end if;
  update store_invitations set revoked_at = now() where id = p_id;
end $$;
revoke execute on function public.revoke_store_invitation(uuid) from public, anon;
grant execute on function public.revoke_store_invitation(uuid) to authenticated;

-- What the invitee sees before accepting: store name, role, and whether the email matches.
create or replace function public.store_invitation_preview(p_token text)
returns table (store_name text, role text, status text, email_matches boolean)
language sql stable security definer set search_path = public, auth as $$
  select o.display_name, i.role::text,
    case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked'
         when i.expires_at <= now() then 'expired' else 'open' end,
    exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = i.email and u.email_confirmed_at is not null)
  from store_invitations i join organizations o on o.id = i.organization_id
  where i.token_hash = app.token_hash(p_token) and auth.uid() is not null;
$$;
revoke execute on function public.store_invitation_preview(text) from public, anon;
grant execute on function public.store_invitation_preview(text) to authenticated;

create or replace function public.accept_store_invitation(p_token text)
returns uuid
language plpgsql security definer set search_path = public, auth as $$
declare i store_invitations%rowtype;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into i from store_invitations where token_hash = app.token_hash(p_token) for update;
  if not found then raise exception 'not_found'; end if;
  if i.accepted_at is not null or i.revoked_at is not null or i.expires_at <= now() then raise exception 'no_longer_valid'; end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = i.email and u.email_confirmed_at is not null)
    then raise exception 'wrong_account'; end if;
  insert into organization_members (organization_id, profile_id, role) values (i.organization_id, auth.uid(), i.role)
  on conflict (organization_id, profile_id) do nothing;
  update store_invitations set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', i.organization_id, 'organization_member', auth.uid()::text, 'joined', jsonb_build_object('role', i.role));
  return i.organization_id;
end $$;
revoke execute on function public.accept_store_invitation(text) from public, anon;
grant execute on function public.accept_store_invitation(text) to authenticated;

-- The team list for members (names and roles); the owner also sees members' emails.
create or replace function public.store_team(p_org uuid)
returns table (profile_id uuid, display_name text, role text, email text, joined_at timestamptz, is_me boolean)
language sql stable security definer set search_path = public, auth as $$
  select m.profile_id, p.display_name, m.role::text,
    case when app.is_org_member(p_org, '{owner}') then u.email::text end, m.created_at, m.profile_id = auth.uid()
  from organization_members m join profiles p on p.id = m.profile_id left join auth.users u on u.id = m.profile_id
  where m.organization_id = p_org and app.is_org_member(p_org)
  order by (m.role = 'owner') desc, m.created_at;
$$;
revoke execute on function public.store_team(uuid) from public, anon;
grant execute on function public.store_team(uuid) to authenticated;

-- Owner changes a member's role (not to or from owner).
create or replace function public.set_store_member_role(p_org uuid, p_profile uuid, p_role public.org_role)
returns void
language plpgsql security definer set search_path = public as $$
declare v_old public.org_role;
begin
  if not app.is_org_member(p_org, '{owner}') then raise exception 'not_allowed'; end if;
  select role into v_old from organization_members where organization_id = p_org and profile_id = p_profile for update;
  if v_old is null then raise exception 'not_found'; end if;
  if v_old = 'owner' or p_role = 'owner' then raise exception 'role_not_allowed'; end if;
  update organization_members set role = p_role where organization_id = p_org and profile_id = p_profile;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, before_state, after_state)
  values (auth.uid(), 'user', p_org, 'organization_member', p_profile::text, 'role_changed',
          jsonb_build_object('role', v_old), jsonb_build_object('role', p_role));
end $$;
revoke execute on function public.set_store_member_role(uuid, uuid, public.org_role) from public, anon;
grant execute on function public.set_store_member_role(uuid, uuid, public.org_role) to authenticated;

-- Owner removes a member, or a member leaves. Owners can't be removed this way.
create or replace function public.remove_store_member(p_org uuid, p_profile uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_role public.org_role;
begin
  select role into v_role from organization_members where organization_id = p_org and profile_id = p_profile for update;
  if v_role is null then raise exception 'not_found'; end if;
  if not (app.is_org_member(p_org, '{owner}') or p_profile = auth.uid()) then raise exception 'not_allowed'; end if;
  if v_role = 'owner' then raise exception 'owner_stays'; end if;
  delete from organization_members where organization_id = p_org and profile_id = p_profile;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, before_state)
  values (auth.uid(), 'user', p_org, 'organization_member', p_profile::text,
          case when p_profile = auth.uid() then 'left' else 'removed' end, jsonb_build_object('role', v_role));
end $$;
revoke execute on function public.remove_store_member(uuid, uuid) from public, anon;
grant execute on function public.remove_store_member(uuid, uuid) to authenticated;
