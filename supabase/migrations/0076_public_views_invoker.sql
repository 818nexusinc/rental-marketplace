-- Security advisor (ERROR): public.public_listings / public.public_storefronts ran with their owner's
-- rights (SECURITY DEFINER views) inside the API schema.
--
-- They exist precisely to show visitors a safe slice of tables visitors cannot read (organizations,
-- addresses → city only), so making them plain invoker views would either break browsing or require
-- opening those tables. Instead the curated query moves to a private schema the Data API does not
-- expose, and the API keeps a thin SECURITY INVOKER view over it. Same names, same columns, filters
-- still push down into the query; app code unchanged.

create schema if not exists public_read;
revoke all on schema public_read from public;
grant usage on schema public_read to anon, authenticated, service_role;
comment on schema public_read is 'Curated read-only projections for the public views in schema public. Not exposed by the Data API.';

alter view public.public_listings set schema public_read;
alter view public.public_storefronts set schema public_read;

create view public.public_listings with (security_invoker = true) as select * from public_read.public_listings;
create view public.public_storefronts with (security_invoker = true) as select * from public_read.public_storefronts;

-- Read-only everywhere (these were granted every privilege by default).
revoke all on public_read.public_listings, public_read.public_storefronts, public.public_listings, public.public_storefronts from anon, authenticated;
grant select on public_read.public_listings, public_read.public_storefronts, public.public_listings, public.public_storefronts to anon, authenticated, service_role;

-- spatial_ref_sys belongs to the PostGIS extension (owned by the platform admin, so RLS cannot be
-- enabled from here). It is public reference data; visitors must not be able to change or empty it.
do $$ begin
  if to_regclass('public.spatial_ref_sys') is not null then
    revoke insert, update, delete, truncate, references, trigger on public.spatial_ref_sys from anon, authenticated;
  end if;
end $$;

notify pgrst, 'reload schema';
