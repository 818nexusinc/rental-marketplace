-- Store teams: the owner invites by email with a role; only the matching confirmed account can
-- accept, once, before expiry; owners change roles and remove members; owners can't be removed;
-- members can't add themselves or others directly.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000e0001', 'owner@team.test', now()),
  ('00000000-0000-0000-0000-0000000e0002', 'mia@team.test', now()),
  ('00000000-0000-0000-0000-0000000e0003', 'stranger@team.test', now()),
  ('00000000-0000-0000-0000-0000000e0004', 'unconfirmed@team.test', null);
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-0000000e0001', 'Owner Olu'), ('00000000-0000-0000-0000-0000000e0002', 'Mia Manager'),
  ('00000000-0000-0000-0000-0000000e0003', 'Sam Stranger'), ('00000000-0000-0000-0000-0000000e0004', 'Una Unconfirmed')
on conflict (id) do nothing;
insert into public.organizations (id, kind, display_name, created_by, status)
values ('00000000-0000-0000-0000-0000000e0f00', 'individual', 'Team Test Store', '00000000-0000-0000-0000-0000000e0001', 'active');

create temp table tt (k text primary key, v text);
grant all on tt to authenticated, service_role;
grant select on public.organization_members, public.store_invitations, public.audit_events to authenticated;

set role authenticated;

-- A stranger can't invite or add themselves.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0003', false);
do $$ begin
  perform public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', 'x@team.test', 'manager');
  assert false, 'stranger invites';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
do $$ begin
  insert into public.organization_members (organization_id, profile_id, role)
  values ('00000000-0000-0000-0000-0000000e0f00', '00000000-0000-0000-0000-0000000e0003', 'manager');
  assert false, 'direct insert';
exception when insufficient_privilege then null;
          when others then assert sqlstate = '42501', sqlerrm;
end $$;

-- The owner invites Mia as a manager; owner role can't be handed out; bad emails refused.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0001', false);
do $$ begin
  begin
    perform public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', 'mia@team.test', 'owner');
    assert false, 'owner role';
  exception when others then assert sqlerrm = 'role_not_allowed', sqlerrm;
  end;
  begin
    perform public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', 'not an email', 'staff');
    assert false, 'email';
  exception when others then assert sqlerrm = 'invalid_email', sqlerrm;
  end;
  begin
    perform public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', 'OWNER@team.test', 'staff');
    assert false, 'already member';
  exception when others then assert sqlerrm = 'already_member', sqlerrm;
  end;
end $$;
insert into tt select 'mia', public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', ' Mia@Team.test ', 'manager');
insert into tt select 'una', public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', 'unconfirmed@team.test', 'staff');
do $$ begin
  assert (select count(*) from public.store_invitations where accepted_at is null and revoked_at is null) = 2, 'owner sees open invitations';
  assert (select email from public.store_invitations where role = 'manager') = 'mia@team.test', 'email normalised';
  assert not exists (select 1 from public.store_invitations where token_hash = (select v from tt where k = 'mia')), 'only the hash is stored';
end $$;

-- The stranger can't accept Mia's invitation.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0003', false);
do $$ declare r record; begin
  select * into r from public.store_invitation_preview((select v from tt where k = 'mia'));
  assert r.store_name = 'Team Test Store' and r.status = 'open' and not r.email_matches, format('%s', r);
  perform public.accept_store_invitation((select v from tt where k = 'mia'));
  assert false, 'stranger accepts';
exception when others then assert sqlerrm = 'wrong_account', sqlerrm;
end $$;

-- An unconfirmed email can't accept either.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0004', false);
do $$ begin
  perform public.accept_store_invitation((select v from tt where k = 'una'));
  assert false, 'unconfirmed';
exception when others then assert sqlerrm = 'wrong_account', sqlerrm;
end $$;

-- Mia accepts once; a second use fails.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0002', false);
do $$ begin
  assert (select email_matches from public.store_invitation_preview((select v from tt where k = 'mia'))), 'matches';
  assert public.accept_store_invitation((select v from tt where k = 'mia')) = '00000000-0000-0000-0000-0000000e0f00', 'joined';
  assert (select role from public.organization_members where organization_id = '00000000-0000-0000-0000-0000000e0f00'
          and profile_id = '00000000-0000-0000-0000-0000000e0002') = 'manager', 'manager';
  begin
    perform public.accept_store_invitation((select v from tt where k = 'mia'));
    assert false, 'reuse';
  exception when others then assert sqlerrm = 'no_longer_valid', sqlerrm;
  end;
  -- Members see names and roles but not emails; a manager can't invite or change roles.
  assert (select count(*) from public.store_team('00000000-0000-0000-0000-0000000e0f00')) = 2, 'team';
  assert (select count(*) from public.store_team('00000000-0000-0000-0000-0000000e0f00') where email is not null) = 0, 'no emails for managers';
  begin
    perform public.create_store_invitation('00000000-0000-0000-0000-0000000e0f00', 'x@team.test', 'staff');
    assert false, 'manager invites';
  exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
  end;
  begin
    perform public.remove_store_member('00000000-0000-0000-0000-0000000e0f00', '00000000-0000-0000-0000-0000000e0001');
    assert false, 'removes owner';
  exception when others then assert sqlerrm in ('not_allowed', 'owner_stays'), sqlerrm;
  end;
end $$;

-- The owner sees emails, changes Mia's role, revokes Una's invitation, then removes Mia.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0001', false);
do $$ begin
  assert (select count(*) from public.store_team('00000000-0000-0000-0000-0000000e0f00') where email is not null) = 2, 'owner sees emails';
  begin
    perform public.set_store_member_role('00000000-0000-0000-0000-0000000e0f00', '00000000-0000-0000-0000-0000000e0002', 'owner');
    assert false, 'promote to owner';
  exception when others then assert sqlerrm = 'role_not_allowed', sqlerrm;
  end;
  perform public.set_store_member_role('00000000-0000-0000-0000-0000000e0f00', '00000000-0000-0000-0000-0000000e0002', 'finance');
  perform public.revoke_store_invitation((select id from public.store_invitations where email = 'unconfirmed@team.test'));
  begin
    perform public.remove_store_member('00000000-0000-0000-0000-0000000e0f00', '00000000-0000-0000-0000-0000000e0001');
    assert false, 'owner removes self';
  exception when others then assert sqlerrm = 'owner_stays', sqlerrm;
  end;
  perform public.remove_store_member('00000000-0000-0000-0000-0000000e0f00', '00000000-0000-0000-0000-0000000e0002');
  assert (select count(*) from public.store_team('00000000-0000-0000-0000-0000000e0f00')) = 1, 'removed';
end $$;

-- A revoked invitation can't be used.
reset role;
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000e0004';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0004', false);
do $$ begin
  perform public.accept_store_invitation((select v from tt where k = 'una'));
  assert false, 'revoked';
exception when others then assert sqlerrm = 'no_longer_valid', sqlerrm;
end $$;
reset role;

do $$ begin
  assert (select count(*) from public.audit_events where organization_id = '00000000-0000-0000-0000-0000000e0f00'
          and action in ('invited', 'joined', 'role_changed', 'removed')) >= 5, 'audited';
end $$;
select 'store team invariants passed';
