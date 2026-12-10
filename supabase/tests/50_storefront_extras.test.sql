\set ON_ERROR_STOP on
create temp table sx (k text primary key, v text);
grant all on sx to authenticated, anon;
insert into sx select 'org', o.id::text from organizations o where o.handle is not null and o.status = 'active' limit 1;
insert into sx select 'handle', handle from organizations where id = (select v::uuid from sx where k = 'org');
insert into sx select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from sx where k = 'org') and m.role = 'owner';
set role authenticated;
select set_config('request.jwt.claim.sub', (select v from sx where k = 'owner'), false);
do $$ begin
  begin
    perform public.set_store_logo((select v::uuid from sx where k = 'org'), 'someone-else/' || gen_random_uuid() || '.png');
    assert false, 'other folder';
  exception when others then assert sqlerrm = 'invalid_path', sqlerrm;
  end;
  perform public.set_store_logo((select v::uuid from sx where k = 'org'), (select v from sx where k = 'org') || '/' || gen_random_uuid() || '.png');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  perform public.set_store_logo((select v::uuid from sx where k = 'org'), null);
  assert false, 'stranger';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
reset role;
set role anon;
do $$ begin assert (select count(*) from public.store_policies((select v from sx where k = 'handle'))) = 1, 'public policies'; end $$;
reset role;
select 'storefront extras invariants passed';
