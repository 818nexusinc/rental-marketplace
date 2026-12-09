-- 0001_foundation.sql
-- Platform foundation: extensions, people, organizations, roles, audit log, outbox,
-- idempotency and integration configuration. Every later module builds on these tables.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create extension if not exists postgis;

create schema if not exists app;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

-- One profile per auth user. A person can be a customer and a member of any number of
-- vendor organizations from the same account (spec §8: no duplicate accounts).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  preferred_locale text not null default 'en-CA' check (preferred_locale in ('en-CA', 'fr-CA')),
  phone_e164 text,
  terms_accepted_version text,
  terms_accepted_at timestamptz,
  is_platform_staff boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Organizations (vendors). Individual vendors get a personal organization too, with
-- kind = 'individual', so an individual is never labelled a registered business (spec §14).
-- ---------------------------------------------------------------------------

create type public.organization_kind as enum ('individual', 'sole_proprietor', 'incorporated');
create type public.business_model as enum ('rental', 'retail', 'hybrid', 'wholesale');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  kind public.organization_kind not null,
  display_name text not null,
  legal_name text,
  business_models public.business_model[] not null default '{rental}',
  stripe_account_id text unique,
  payouts_enabled boolean not null default false,
  status text not null default 'onboarding' check (status in ('onboarding', 'active', 'restricted', 'suspended')),
  is_demo boolean not null default false,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint legal_name_only_for_businesses check (kind <> 'individual' or legal_name is null)
);
create trigger organizations_touch before update on public.organizations
  for each row execute function app.touch_updated_at();

create type public.org_role as enum (
  'owner', 'manager', 'staff', 'warehouse', 'delivery', 'finance'
);

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.org_role not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, profile_id)
);
create index organization_members_profile_idx on public.organization_members (profile_id);

-- The creator of an organization becomes its owner in the same transaction.
create or replace function app.add_creator_as_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.organization_members (organization_id, profile_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end $$;

create trigger organizations_creator_owner after insert on public.organizations
  for each row execute function app.add_creator_as_owner();

-- Platform staff roles (support, compliance, claims, admin). Separate from vendor roles.
create type public.staff_role as enum (
  'support', 'insurance_ops', 'claims_reviewer', 'compliance', 'finance', 'admin', 'super_admin'
);

create table public.staff_roles (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  granted_by uuid references public.profiles (id),
  granted_at timestamptz not null default now(),
  primary key (profile_id, role)
);

-- Authorization helpers used by RLS policies. security definer so policies can read the
-- membership tables without recursive RLS evaluation.
create or replace function app.is_org_member(org uuid, roles public.org_role[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org
      and m.profile_id = auth.uid()
      and (roles is null or m.role = any (roles))
  );
$$;

create or replace function app.has_staff_role(roles public.staff_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff_roles s
    where s.profile_id = auth.uid() and s.role = any (roles)
  );
$$;

-- ---------------------------------------------------------------------------
-- Audit log: append-only record of every material state change (spec §111).
-- ---------------------------------------------------------------------------

create table public.audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_profile_id uuid references public.profiles (id),
  actor_kind text not null check (actor_kind in ('user', 'staff', 'system', 'ai_agent', 'webhook')),
  organization_id uuid references public.organizations (id),
  entity_type text not null,
  entity_id text not null,
  action text not null,
  before_state jsonb,
  after_state jsonb,
  correlation_id uuid,
  metadata jsonb not null default '{}'
);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id, occurred_at desc);
create index audit_events_org_idx on public.audit_events (organization_id, occurred_at desc);

create or replace function app.forbid_mutation() returns trigger
language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name;
end $$;

create trigger audit_events_append_only before update or delete on public.audit_events
  for each row execute function app.forbid_mutation();

-- ---------------------------------------------------------------------------
-- Transactional outbox for internal domain events (spec §99). Written in the same
-- transaction as the state change; a durable worker publishes and marks them.
-- ---------------------------------------------------------------------------

create table public.outbox_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  aggregate_type text not null,
  aggregate_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  attempts int not null default 0,
  last_error text
);
create index outbox_unpublished_idx on public.outbox_events (created_at) where published_at is null;

-- ---------------------------------------------------------------------------
-- Idempotency keys for webhooks and chargeable external calls (spec §58, §105 #7, #31).
-- ---------------------------------------------------------------------------

create table public.idempotency_keys (
  scope text not null,
  key text not null,
  request_hash text,
  status text not null default 'in_progress' check (status in ('in_progress', 'succeeded', 'failed', 'uncertain')),
  response jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (scope, key)
);

-- ---------------------------------------------------------------------------
-- Integration Hub configuration (spec §92). Secrets never live here, only in env vars.
-- ---------------------------------------------------------------------------

create table public.integration_configs (
  provider text primary key,
  mode text not null default 'disabled' check (mode in ('disabled', 'sandbox', 'production')),
  enabled_capabilities text[] not null default '{}',
  activation_dependency text,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

insert into public.integration_configs (provider, mode, activation_dependency) values
  ('stripe_connect', 'disabled', 'Canadian Stripe platform account approved for marketplace payouts'),
  ('stripe_identity', 'disabled', 'Stripe Identity public beta access for a Canada-based business'),
  ('stripe_tax', 'disabled', 'GST/HST and provincial tax registrations, accountant review'),
  ('google_maps', 'disabled', 'Google Cloud billing account and restricted API keys'),
  ('resend', 'disabled', 'Verified sending domain'),
  ('twilio_verify', 'disabled', 'Twilio account with Canadian sender'),
  ('anthropic', 'disabled', 'API key and monthly budget limit'),
  ('freightcom', 'disabled', 'Freightcom account, API key and written permission for the marketplace account model'),
  ('insurance', 'disabled', 'Signed agreement with a licensed Canadian insurer, broker or embedded provider; licensing confirmed');

-- ---------------------------------------------------------------------------
-- Profile creation on sign-up
-- ---------------------------------------------------------------------------

create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.staff_roles enable row level security;
alter table public.audit_events enable row level security;
alter table public.outbox_events enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.integration_configs enable row level security;

create policy profiles_self_read on public.profiles for select
  using (id = auth.uid() or app.has_staff_role('{support,compliance,admin,super_admin}'));
create policy profiles_self_update on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid() and is_platform_staff = false);

create policy organizations_public_read on public.organizations for select
  using (status = 'active' or app.is_org_member(id) or app.has_staff_role('{support,compliance,admin,super_admin}'));
create policy organizations_owner_update on public.organizations for update
  using (app.is_org_member(id, '{owner,manager}'));
create policy organizations_create on public.organizations for insert
  with check (created_by = auth.uid());

create policy members_read on public.organization_members for select
  using (profile_id = auth.uid() or app.is_org_member(organization_id) or app.has_staff_role('{admin,super_admin}'));
create policy members_manage on public.organization_members for all
  using (app.is_org_member(organization_id, '{owner}'))
  with check (app.is_org_member(organization_id, '{owner}'));

create policy staff_roles_read on public.staff_roles for select
  using (profile_id = auth.uid() or app.has_staff_role('{super_admin}'));

create policy audit_read on public.audit_events for select
  using (app.has_staff_role('{compliance,admin,super_admin}') or (organization_id is not null and app.is_org_member(organization_id, '{owner,manager}')));

create policy integration_configs_admin_read on public.integration_configs for select
  using (app.has_staff_role('{admin,super_admin}'));
-- outbox_events and idempotency_keys: no policies, service role only.
