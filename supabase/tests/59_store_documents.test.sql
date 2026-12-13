-- Store documents: private, staff-reviewed, verified kinds shown publicly.
\set ON_ERROR_STOP on
create temp table sd (k text primary key, v text);
grant all on sd to authenticated, service_role, anon;
insert into sd select 'org', o.id::text from organizations o where o.status = 'active' and o.handle is not null order by o.created_at limit 1;
insert into sd select 'handle', handle from organizations where id = (select v::uuid from sd where k = 'org');
insert into store_documents (id, organization_id, kind, title, document_path, document_sha256)
values ('00000000-0000-0000-0000-0000000d0c01', (select v::uuid from sd where k = 'org'), 'business_licence', 'City licence', 'x/y.pdf', 'abc');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000d0c09', 'staffdoc@docs.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000d0c09', 'Staff Doc') on conflict (id) do nothing;

set role anon;
do $$ begin
  begin perform 1 from store_documents; assert false, 'anon read'; exception when insufficient_privilege then null; end;
  assert public.store_verified_documents((select v from sd where k = 'handle')) = '{}', 'nothing verified yet';
end $$;
reset role;

set role service_role;
do $$ begin
  begin perform public.review_store_document('00000000-0000-0000-0000-0000000d0c01', '00000000-0000-0000-0000-0000000d0c09', 'approved', '');
    assert false, 'not staff'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000d0c09', 'compliance');
set role service_role;
select public.review_store_document('00000000-0000-0000-0000-0000000d0c01', '00000000-0000-0000-0000-0000000d0c09', 'approved', '');
reset role;
set role anon;
do $$ begin
  assert public.store_verified_documents((select v from sd where k = 'handle')) = '{business_licence}', 'verified';
end $$;
reset role;
select 'store documents invariants passed';
