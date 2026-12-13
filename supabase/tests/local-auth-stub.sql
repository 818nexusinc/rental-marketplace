-- Supabase installs extensions such as pgcrypto into an "extensions" schema, not public;
-- do the same so functions that rely on public-only search paths fail here too.
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;

-- Minimal stand-in for Supabase's auth schema so migrations can be tested on plain Postgres.
-- Never applied to a Supabase project (Supabase provides the real auth schema).
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}',
  email_confirmed_at timestamptz,
  phone text,
  phone_confirmed_at timestamptz
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
end $$;

-- Minimal stand-in for Supabase Storage's tables (buckets and objects, RLS on).
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
-- As on Supabase, API roles can use extension functions.
grant usage on schema extensions to anon, authenticated, service_role;
-- As on Supabase, the service role can use every table in public (it also bypasses RLS).
grant usage on schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
-- As on Supabase, the API roles get every table in public by default when it's created; RLS and
-- later migrations (revokes, column grants) narrow that. Tests must not re-grant afterwards, or
-- they'd undo those migrations.
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
