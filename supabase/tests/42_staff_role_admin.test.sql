-- Staff role admin: only super admins grant/revoke; confirmed accounts only; the last super
-- admin stays; changes are audited.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000f0001', 'boss@staff.test', now()),
  ('00000000-0000-0000-0000-0000000f0002', 'helper@staff.test', now()),
  ('00000000-0000-0000-0000-0000000f0003', 'pending@staff.test', null);
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-0000000f0001', 'Boss'), ('00000000-0000-0000-0000-0000000f0002', 'Helper'), ('00000000-0000-0000-0000-0000000f0003', 'Pending')
on conflict (id) do nothing;
delete from staff_roles where role = 'super_admin';
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000f0001', 'super_admin');

-- Signed-in users can't call these at all.
set role authenticated;
do $$ begin
  perform public.grant_staff_role('00000000-0000-0000-0000-0000000f0001', 'helper@staff.test', 'support');
  assert false, 'authenticated call';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
do $$ begin
  begin
    perform public.grant_staff_role('00000000-0000-0000-0000-0000000f0002', 'helper@staff.test', 'admin');
    assert false, 'non super admin grants';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.grant_staff_role('00000000-0000-0000-0000-0000000f0001', 'pending@staff.test', 'support');
    assert false, 'unconfirmed';
  exception when others then assert sqlerrm = 'no_such_account', sqlerrm;
  end;
  assert public.grant_staff_role('00000000-0000-0000-0000-0000000f0001', ' HELPER@staff.test', 'support') = '00000000-0000-0000-0000-0000000f0002', 'granted';
  perform public.grant_staff_role('00000000-0000-0000-0000-0000000f0001', 'helper@staff.test', 'support'); -- idempotent
  assert (select is_platform_staff from profiles where id = '00000000-0000-0000-0000-0000000f0002'), 'flagged as staff';
  assert (select roles from public.staff_directory('00000000-0000-0000-0000-0000000f0001') where profile_id = '00000000-0000-0000-0000-0000000f0002') = '{support}', 'directory';
  begin
    perform public.revoke_staff_role('00000000-0000-0000-0000-0000000f0001', '00000000-0000-0000-0000-0000000f0001', 'super_admin');
    assert false, 'last super admin';
  exception when others then assert sqlerrm = 'last_super_admin', sqlerrm;
  end;
  perform public.revoke_staff_role('00000000-0000-0000-0000-0000000f0001', '00000000-0000-0000-0000-0000000f0002', 'support');
  assert not (select is_platform_staff from profiles where id = '00000000-0000-0000-0000-0000000f0002'), 'unflagged';
end $$;
reset role;

do $$ begin
  assert (select count(*) from audit_events where entity_type = 'staff_role' and entity_id = '00000000-0000-0000-0000-0000000f0002') >= 2, 'audited';
end $$;
select 'staff role admin invariants passed';
