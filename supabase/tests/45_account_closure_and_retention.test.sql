-- Account closure: blocked while orders are open; then removes personal details, hides the
-- person's stores, closes the request. Retention: previews always, removes only approved kinds.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000c1001', 'leaving@close.test', now());
insert into public.profiles (id, display_name, phone_e164) values ('00000000-0000-0000-0000-0000000c1001', 'Lea Leaving', '+15065550100')
on conflict (id) do update set display_name = excluded.display_name, phone_e164 = excluded.phone_e164;
insert into public.customer_home_addresses (profile_id, line1, city, province, postal_code)
values ('00000000-0000-0000-0000-0000000c1001', '1 Main St', 'Moncton', 'NB', 'E1C 1A1');
insert into public.organizations (id, kind, display_name, created_by, status)
values ('00000000-0000-0000-0000-0000000c10f0', 'individual', 'Lea''s Things', '00000000-0000-0000-0000-0000000c1001', 'active');
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000f0001', 'support') on conflict do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c1001', false);
select public.request_account_closure('Moving away');
reset role;

-- An open order blocks closure.
create temp table cl (k text primary key, v text);
grant all on cl to service_role;
insert into cl select 'req', id::text from privacy_requests where profile_id = '00000000-0000-0000-0000-0000000c1001' and kind = 'closure';
insert into orders (id, order_number, customer_profile_id, status, subtotal_cents, total_charged_cents)
values ('00000000-0000-0000-0000-0000000c10a0', 'RM-C1A0C1A0C1', '00000000-0000-0000-0000-0000000c1001', 'confirmed', 100, 100);

set role service_role;
do $$ begin
  assert (select count(*) from public.account_closure_blockers('00000000-0000-0000-0000-0000000c1001') where blocker = 'open_orders_as_customer') = 1, 'blocker listed';
  begin
    perform public.close_account('00000000-0000-0000-0000-0000000f0002', (select v::uuid from cl where k = 'req'));
    assert false, 'non staff closes';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.close_account('00000000-0000-0000-0000-0000000f0001', (select v::uuid from cl where k = 'req'));
    assert false, 'closes with open order';
  exception when others then assert sqlerrm = 'blocked', sqlerrm;
  end;
end $$;
reset role;
update orders set status = 'completed' where id = '00000000-0000-0000-0000-0000000c10a0';

set role service_role;
do $$ begin
  assert public.close_account('00000000-0000-0000-0000-0000000f0001', (select v::uuid from cl where k = 'req'), 'Done') = '00000000-0000-0000-0000-0000000c1001', 'closed';
  assert (select display_name from profiles where id = '00000000-0000-0000-0000-0000000c1001') = 'Closed account', 'name removed';
  assert (select phone_e164 from profiles where id = '00000000-0000-0000-0000-0000000c1001') is null, 'phone removed';
  assert (select closed_at from profiles where id = '00000000-0000-0000-0000-0000000c1001') is not null, 'closed_at';
  assert not exists (select 1 from customer_home_addresses where profile_id = '00000000-0000-0000-0000-0000000c1001'), 'address removed';
  assert (select status from organizations where id = '00000000-0000-0000-0000-0000000c10f0') = 'suspended', 'store hidden';
  assert (select status from privacy_requests where id = (select v::uuid from cl where k = 'req')) = 'done', 'request done';
  assert exists (select 1 from orders where id = '00000000-0000-0000-0000-0000000c10a0'), 'orders kept';
  begin
    perform public.close_account('00000000-0000-0000-0000-0000000f0001', (select v::uuid from cl where k = 'req'));
    assert false, 'twice';
  exception when others then assert sqlerrm = 'not_open', sqlerrm;
  end;
end $$;
reset role;

-- Retention: off by default, previews counts, removes nothing until approved.
insert into email_messages (dedupe_key, template, to_email, locale, subject, created_at)
values ('ret-old-1', 'new_message', 'x@close.test', 'en-CA', 'old', now() - interval '400 days');
set role service_role;
do $$ declare r record; begin
  select * into r from public.run_retention(true) where data_kind = 'email_messages';
  assert not r.enabled and r.due >= 1 and r.removed = 0, format('off: %s', r);
  begin
    perform public.set_retention_policy('00000000-0000-0000-0000-0000000f0002', 'email_messages', 365, true);
    assert false, 'non super admin enables';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.set_retention_policy('00000000-0000-0000-0000-0000000f0001', 'email_messages', 7, true);
    assert false, 'too short';
  exception when others then null;
  end;
end $$;
reset role;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000f0001', 'super_admin') on conflict do nothing;
set role service_role;
do $$ declare r record; begin
  perform public.set_retention_policy('00000000-0000-0000-0000-0000000f0001', 'email_messages', 365, true);
  select * into r from public.run_retention(true) where data_kind = 'email_messages';
  assert r.enabled and r.removed >= 1, format('on: %s', r);
  assert not exists (select 1 from email_messages where dedupe_key = 'ret-old-1'), 'old email removed';
  perform public.set_retention_policy('00000000-0000-0000-0000-0000000f0001', 'email_messages', 365, false);
end $$;
reset role;
select 'account closure and retention invariants passed';
