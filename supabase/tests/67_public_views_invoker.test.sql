-- 0076: the public views run with the caller's rights, read through a private projection, and are read-only.
do $$
begin
  assert (select 'security_invoker=true' = any(reloptions) from pg_class where oid = 'public.public_listings'::regclass), 'listings view is invoker';
  assert (select 'security_invoker=true' = any(reloptions) from pg_class where oid = 'public.public_storefronts'::regclass), 'storefronts view is invoker';
  assert to_regclass('public_read.public_listings') is not null and to_regclass('public_read.public_storefronts') is not null, 'private projections exist';
  assert has_table_privilege('anon', 'public.public_listings', 'select'), 'visitors can browse listings';
  assert has_table_privilege('anon', 'public.public_storefronts', 'select'), 'visitors can browse stores';
  assert not has_table_privilege('anon', 'public.public_listings', 'insert,update,delete,truncate'), 'listings view read-only';
  assert not has_table_privilege('authenticated', 'public.public_storefronts', 'insert,update,delete,truncate'), 'storefronts view read-only';
  assert not exists (select 1 from pg_namespace where nspname = 'public_read' and has_schema_privilege('public', oid, 'usage')), 'private schema not open to PUBLIC';
end $$;

-- A visitor reads through the views without being able to read the underlying tables directly.
set role anon;
do $$
declare n bigint;
begin
  select count(*) into n from public.public_listings;
  select count(*) into n from public.public_storefronts;
  begin
    perform 1 from public_read.public_listings limit 1;
  exception when insufficient_privilege then
    raise exception 'anon must reach the projection through the view';
  end;
end $$;
reset role;
