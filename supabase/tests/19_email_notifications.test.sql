-- Email log: one row per dedupe key, recipients come from auth.users, server-only helpers.
\set ON_ERROR_STOP on

set role service_role;
do $$
declare
  v_org uuid := '10000000-0000-0000-0000-0000000001a1';  -- from 18_insurance_certificates
  v_owner uuid := '00000000-0000-0000-0000-0000000001a1';
  r record;
begin
  select * into r from public.email_recipient(v_owner);
  assert r.email = 'insured-owner@example.test', 'recipient email from auth.users';
  assert (select count(*) from public.store_email_recipients(v_org)) = 1, 'store owner is a recipient';

  insert into email_messages (dedupe_key, template, to_profile_id, to_email, subject)
  values ('test:1', 'order_confirmed_customer', v_owner, r.email, 'Hello');
  begin
    insert into email_messages (dedupe_key, template, to_email, subject) values ('test:1', 'x', 'a@b.c', 'again');
    assert false, 'dedupe key is unique';
  exception when unique_violation then null;
  end;
end $$;
reset role;

do $$ begin
  assert not has_function_privilege('authenticated', 'public.email_recipient(uuid)', 'execute'), 'emails are server-only';
  assert not has_function_privilege('anon', 'public.store_email_recipients(uuid)', 'execute'), 'emails are server-only';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000001a1', false);
do $$ begin
  assert (select count(*) from email_messages) = 0, 'non-staff see no email log';
end $$;
reset role;
\echo 'email notification invariants passed'
