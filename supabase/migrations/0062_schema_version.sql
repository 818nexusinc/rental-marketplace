-- 0062_schema_version.sql
-- The app compares this with EXPECTED_SCHEMA_VERSION (src/lib/schema-status.ts) and shows a
-- clear notice in the dashboards when migrations haven't been applied yet. Each later
-- migration that the app depends on redefines this function with its own number.
create or replace function public.schema_version() returns int language sql immutable as $$ select 62 $$;
grant execute on function public.schema_version() to anon, authenticated, service_role;
