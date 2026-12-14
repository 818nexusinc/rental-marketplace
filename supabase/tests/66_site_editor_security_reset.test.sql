-- 0074: brand setting, database rate limits, and the launch data reset (runs last: it empties the data).
\set ON_ERROR_STOP on
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000007a001', 'owner@reset.test', now()), ('00000000-0000-0000-0000-00000007a002', 'spammer@reset.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-00000007a001', 'Super Owner'), ('00000000-0000-0000-0000-00000007a002', 'Spam Bot')
  on conflict (id) do nothing;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-00000007a001', 'super_admin');

do $$ begin
  assert (select value ->> 'name_fr' from site_settings where key = 'brand') = 'Marché de location', 'brand setting';
  assert exists (select 1 from storage.buckets where id = 'site-assets' and public), 'logo bucket';
end $$;

-- 01_core grants every app.* function to authenticated for its own checks; undo that for this one.
revoke execute on function app.rate_hit(text, text, int, int) from authenticated;
-- A person can't post more than 10 requests a day, even calling the API directly.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000007a002', false);
do $$ declare i int; begin
  for i in 1..10 loop perform app.rate_hit('test_bucket', 'x', 10, 60); end loop;
  assert false, 'app.rate_hit must not be callable by users';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ declare i int; ok boolean; begin
  for i in 1..3 loop ok := public.rate_limit_hit('signin', 'ip-hash-1', 3, 600); assert ok, 'within limit'; end loop;
  assert not public.rate_limit_hit('signin', 'ip-hash-1', 3, 600), 'fourth refused';
  assert public.rate_limit_hit('signin', 'ip-hash-2', 3, 600), 'other ip fine';
end $$;
-- The insert trigger counts per person per table.
insert into rate_hits (bucket, actor, window_start, hits)
  values ('item_requests', '00000000-0000-0000-0000-00000007a002', to_timestamp(floor(extract(epoch from now()) / 86400) * 86400), 10);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000007a002', false);
do $$ begin
  begin perform public.save_item_request(null, 'Pressure washer', '', null, '{rent}', null, null, null, 'Moncton', 'E1C 4B2'); assert false, 'throttled';
  exception when others then assert sqlerrm = 'rate_limited', sqlerrm; end;
  begin perform 1 from rate_hits; assert false, 'hidden'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Reset: super admin only, typed confirmation, refused while real payments exist.
set role service_role;
do $$ begin
  begin perform public.reset_marketplace_data('00000000-0000-0000-0000-00000006a001', 'CLEAR ALL DATA'); assert false, 'admin is not super admin';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm; end;
  begin perform public.reset_marketplace_data('00000000-0000-0000-0000-00000007a001', 'clear'); assert false, 'confirm';
  exception when others then assert sqlerrm = 'confirm_text', sqlerrm; end;
end $$;
reset role;
-- Make sure one real payment exists, then check the refusal.
update payments set is_sandbox = false, status = 'succeeded' where id = (select id from payments limit 1);
do $$ begin
  if exists (select 1 from payments) then
    begin perform public.reset_marketplace_data('00000000-0000-0000-0000-00000007a001', 'CLEAR ALL DATA'); assert false, 'live money';
    exception when others then assert sqlerrm = 'live_payments_exist', sqlerrm; end;
  end if;
end $$;
update payments set is_sandbox = true;
update orders set is_sandbox = true;

create temp table rs as select (select count(*) from ledger_accounts where organization_id is null) as platform_accounts,
  (select count(*) from categories) as categories, (select count(*) from staff_roles) as staff, (select count(*) from site_pages) as pages;
grant select on rs to service_role;
set role service_role;
do $$ declare r jsonb; begin
  r := public.reset_marketplace_data('00000000-0000-0000-0000-00000007a001', 'CLEAR ALL DATA');
  assert (r ->> 'stores')::int > 0, 'reported what was there';
  assert (select count(*) from organizations) = 0, 'stores cleared';
  assert (select count(*) from products) = 0 and (select count(*) from orders) = 0 and (select count(*) from order_messages) = 0, 'data cleared';
  assert (select count(*) from ledger_accounts where organization_id is null) = (select platform_accounts from rs), 'platform ledger accounts kept';
  assert (select count(*) from ledger_accounts where organization_id is not null) = 0, 'store ledger accounts gone';
  assert (select count(*) from categories) = (select categories from rs), 'categories kept';
  assert (select count(*) from staff_roles) = (select staff from rs), 'staff kept';
  assert (select count(*) from site_pages) = (select pages from rs), 'content kept';
  assert not exists (select 1 from profiles p where not exists (select 1 from staff_roles s where s.profile_id = p.id)), 'members gone';
  assert (select count(*) from audit_events where action = 'data_cleared_for_launch') = 1, 'reset recorded';
  assert public.schema_version() >= 74, 'schema version';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where email = 'spammer@reset.test'), 'accounts gone';
  assert exists (select 1 from auth.users where email = 'owner@reset.test'), 'staff account kept';
end $$;
