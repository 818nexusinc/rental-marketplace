-- 0074: Site editor (logo, name, tagline), spam and abuse limits, and a one-time "clear all data"
-- for going live.

-- 1. Site editor -------------------------------------------------------------------------------
alter table public.site_settings drop constraint if exists site_settings_key_check;
alter table public.site_settings add constraint site_settings_key_check
  check (key in ('banners', 'theme', 'nav_header', 'nav_footer', 'social', 'seo', 'brand'));
insert into public.site_settings (key, value) values ('brand', jsonb_build_object(
  'name_en', 'Rental Marketplace', 'name_fr', 'Marché de location',
  'tagline_en', 'Rent, buy or give away with checked members and local stores across New Brunswick.',
  'tagline_fr', 'Louez, achetez ou donnez auprès de membres vérifiés et de boutiques locales partout au Nouveau-Brunswick.',
  'logo_path', null, 'show_name', true))
on conflict (key) do nothing;

-- Public logo files. Only the server (service role, after a staff check) writes here; no SVG.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('site-assets', 'site-assets', true, 1048576, '{image/webp,image/jpeg,image/png}')
on conflict (id) do nothing;

-- 2. Spam and abuse limits ---------------------------------------------------------------------
-- Counters per action and per person (or hashed IP), in fixed windows. Enforced in the database,
-- so calling the API directly with a user's token can't get around them.
create table public.rate_hits (
  bucket text not null check (length(bucket) <= 60),
  actor text not null check (length(actor) <= 80),
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, actor, window_start)
);
alter table public.rate_hits enable row level security; -- no policies: nobody reads it through the API
revoke all on public.rate_hits from anon, authenticated;

-- True when the action may go ahead; counts it either way.
create or replace function app.rate_hit(p_bucket text, p_actor text, p_max int, p_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds); n int;
begin
  insert into rate_hits (bucket, actor, window_start, hits) values (p_bucket, p_actor, w, 1)
  on conflict (bucket, actor, window_start) do update set hits = rate_hits.hits + 1
  returning hits into n;
  return n <= p_max;
end $$;
revoke all on function app.rate_hit(text, text, int, int) from public, anon, authenticated;

-- For the app (sign-in, sign-up, share links): keyed by a hashed IP or an id.
create or replace function public.rate_limit_hit(p_bucket text, p_actor text, p_max int, p_seconds int)
returns boolean language sql security definer set search_path = public as $$
  select app.rate_hit(left(p_bucket, 60), left(p_actor, 80), greatest(p_max, 1), least(greatest(p_seconds, 10), 86400));
$$;
revoke all on function public.rate_limit_hit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, int, int) to service_role;

-- Trigger: limits how many rows one signed-in person can add to a table in a window.
-- Arguments: max rows, window in seconds. The server's own writes (no auth.uid()) aren't limited.
create or replace function app.throttle_inserts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not app.rate_hit(tg_table_name, auth.uid()::text, tg_argv[0]::int, tg_argv[1]::int) then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'Too many in a short time. Please wait a bit and try again.';
  end if;
  return new;
end $$;

create trigger throttle_order_messages before insert on public.order_messages for each row execute function app.throttle_inserts('40', '600');
create trigger throttle_item_requests before insert on public.item_requests for each row execute function app.throttle_inserts('10', '86400');
create trigger throttle_request_offers before insert on public.request_offers for each row execute function app.throttle_inserts('30', '3600');
create trigger throttle_store_reviews before insert on public.store_reviews for each row execute function app.throttle_inserts('10', '86400');
create trigger throttle_listing_reviews before insert on public.listing_reviews for each row execute function app.throttle_inserts('10', '86400');
create trigger throttle_rental_quotes before insert on public.rental_quotes for each row execute function app.throttle_inserts('20', '86400');
create trigger throttle_products before insert on public.products for each row execute function app.throttle_inserts('60', '3600');
create trigger throttle_organizations before insert on public.organizations for each row execute function app.throttle_inserts('5', '86400');
create trigger throttle_catalog_requests before insert on public.catalog_requests for each row execute function app.throttle_inserts('20', '86400');
create trigger throttle_cart_items before insert on public.cart_items for each row execute function app.throttle_inserts('120', '3600');

-- Old counters are only useful for a day.
create or replace function public.prune_rate_hits() returns int language sql security definer set search_path = public as $$
  with d as (delete from rate_hits where window_start < now() - interval '2 days' returning 1) select count(*)::int from d;
$$;
revoke all on function public.prune_rate_hits() from public, anon, authenticated;
grant execute on function public.prune_rate_hits() to service_role;

-- 3. Clear all data before going live ----------------------------------------------------------
-- Settings, content, categories, plans, templates, the platform's ledger accounts, staff and their
-- accounts, the AI agent setup and the owner's outreach list are kept. Everything people and
-- stores created (accounts, stores, listings, orders, messages, requests, reviews, logs) goes.
-- Refused once a real (non-sandbox) payment exists: real money needs its records.
create or replace function app.reset_keep_tables() returns text[] language sql immutable as $$
  select array['agreement_templates', 'ai_agents', 'catalog_products', 'categories', 'category_filters', 'collections',
    'corporate_insurance_policies', 'email_template_overrides', 'faqs', 'integration_configs', 'ledger_accounts', 'market_regions',
    'outreach_prospects', 'platform_settings', 'profiles', 'rate_hits', 'retention_policies', 'signup_questions', 'site_pages',
    'site_settings', 'spatial_ref_sys', 'staff_roles', 'store_plans'];
$$;

create or replace function public.data_reset_preview(p_staff uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles where profile_id = p_staff and role = 'super_admin') then raise exception 'not_authorized'; end if;
  return jsonb_build_object(
    'members', (select count(*) from profiles p where not exists (select 1 from staff_roles s where s.profile_id = p.id)),
    'staff', (select count(distinct profile_id) from staff_roles),
    'stores', (select count(*) from organizations),
    'listings', (select count(*) from products),
    'orders', (select count(*) from orders),
    'messages', (select count(*) from order_messages),
    'requests', (select count(*) from item_requests),
    'reviews', (select count(*) from store_reviews) + (select count(*) from listing_reviews),
    'live_payments', (select count(*) from payments where not is_sandbox and status = 'succeeded'),
    'live_orders', (select count(*) from orders where not is_sandbox and not is_demo and status in ('confirmed', 'completed'))
  );
end $$;

create or replace function public.reset_marketplace_data(p_staff uuid, p_confirm text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  before jsonb;
  tables text;
  deleted_users int;
begin
  if not exists (select 1 from staff_roles where profile_id = p_staff and role = 'super_admin') then raise exception 'not_authorized'; end if;
  if p_confirm is distinct from 'CLEAR ALL DATA' then raise exception 'confirm_text'; end if;
  if exists (select 1 from payments where not is_sandbox and status = 'succeeded')
     or exists (select 1 from orders where not is_sandbox and not is_demo and status in ('confirmed', 'completed')) then
    raise exception 'live_payments_exist';
  end if;
  before := public.data_reset_preview(p_staff);

  -- Keep the platform's own ledger accounts (store accounts go with the stores).
  create temp table keep_ledger_accounts on commit drop as select * from ledger_accounts where organization_id is null;

  -- One TRUNCATE without CASCADE: if a kept table still pointed at cleared data, this fails
  -- (and nothing changes) instead of silently emptying the kept table.
  select string_agg(format('public.%I', tablename), ', ' order by tablename) into tables
  from pg_tables where schemaname = 'public' and tablename <> all (array_remove(app.reset_keep_tables(), 'ledger_accounts'));
  execute 'truncate ' || tables || ' restart identity';
  insert into ledger_accounts select * from keep_ledger_accounts;

  -- Collections hold listing codes; empty the hand-picked ones.
  update collections set share_codes = '{}';
  -- Every account except staff. Profiles go with them.
  with d as (delete from auth.users u where not exists (select 1 from staff_roles s where s.profile_id = u.id) returning 1)
  select count(*) into deleted_users from d;
  delete from profiles p where not exists (select 1 from staff_roles s where s.profile_id = p.id);

  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, before_state, after_state)
  values (p_staff, 'staff', 'platform', 'all', 'data_cleared_for_launch', before, jsonb_build_object('accounts_deleted', deleted_users));
  return before || jsonb_build_object('accounts_deleted', deleted_users);
end $$;

revoke all on function public.data_reset_preview(uuid), public.reset_marketplace_data(uuid, text) from public, anon, authenticated;
grant execute on function public.data_reset_preview(uuid), public.reset_marketplace_data(uuid, text) to service_role;

create or replace function public.schema_version() returns int language sql immutable as $$ select 74 $$;
