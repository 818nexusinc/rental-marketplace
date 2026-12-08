-- 0002_trust.sql
-- Trust and Identity OS (spec §12-17): verification sessions and records, Trust Passport
-- badges derived from records, risk assessments and compliance reviews.
-- No raw government ID images are stored: only provider references and outcomes (spec §13).

create type public.verification_kind as enum (
  'email', 'phone', 'address', 'identity_document', 'business', 'payout_account', 'insurance', 'category_approval'
);

create type public.verification_outcome as enum ('pending', 'verified', 'requires_review', 'rejected', 'expired', 'revoked');

-- A verification attempt with an external provider (or a manual review).
create table public.verification_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  kind public.verification_kind not null,
  provider text not null,                       -- e.g. 'stripe_identity', 'manual', 'supabase_auth'
  provider_session_ref text,                    -- provider's id; never the document itself
  status text not null default 'created' check (status in ('created', 'processing', 'completed', 'canceled', 'failed')),
  is_sandbox boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint verification_subject check ((profile_id is not null) <> (organization_id is not null))
);
create unique index verification_sessions_provider_ref_idx on public.verification_sessions (provider, provider_session_ref)
  where provider_session_ref is not null;
create trigger verification_sessions_touch before update on public.verification_sessions
  for each row execute function app.touch_updated_at();

-- The authoritative result. Badges are derived from these rows only (spec §16).
create table public.verification_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.verification_sessions (id),
  profile_id uuid references public.profiles (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  kind public.verification_kind not null,
  outcome public.verification_outcome not null,
  evidence_summary jsonb not null default '{}',  -- minimal facts, e.g. {"document_country":"CA","age_over_18":true}
  decided_by_profile_id uuid references public.profiles (id),  -- null when decided by provider
  decided_at timestamptz not null default now(),
  expires_at timestamptz,
  is_sandbox boolean not null default false,
  constraint verification_record_subject check ((profile_id is not null) <> (organization_id is not null))
);
create index verification_records_profile_idx on public.verification_records (profile_id, kind, decided_at desc);
create index verification_records_org_idx on public.verification_records (organization_id, kind, decided_at desc);

-- Current verified attributes per subject: the latest record per kind that is verified and unexpired.
-- Sandbox records never produce public badges.
-- A later rejected/revoked/expired record removes the badge, because only the latest counts.
create or replace view public.trust_badges with (security_invoker = true) as
select profile_id, organization_id, kind, decided_at, expires_at
from (
  select distinct on (coalesce(profile_id, organization_id), kind)
    profile_id, organization_id, kind, outcome, decided_at, expires_at
  from public.verification_records
  where is_sandbox = false
  order by coalesce(profile_id, organization_id), kind, decided_at desc
) latest
where outcome = 'verified' and (expires_at is null or expires_at > now());

create table public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  subject_type text not null check (subject_type in ('order', 'vendor_order', 'profile', 'organization', 'listing')),
  subject_id uuid not null,
  rules_version text not null,
  signals jsonb not null,        -- only lawful, non-protected signals (spec §17)
  outcome text not null check (outcome in ('proceed', 'request_verification', 'require_documentation', 'require_protection', 'manual_review', 'restrict')),
  reasons text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index risk_assessments_subject_idx on public.risk_assessments (subject_type, subject_id, created_at desc);

create table public.compliance_reviews (
  id uuid primary key default gen_random_uuid(),
  subject_type text not null,
  subject_id uuid not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'in_review', 'approved', 'rejected', 'appealed', 'closed')),
  assigned_to uuid references public.profiles (id),
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index compliance_reviews_open_idx on public.compliance_reviews (status, created_at) where status in ('open', 'in_review', 'appealed');

alter table public.verification_sessions enable row level security;
alter table public.verification_records enable row level security;
alter table public.risk_assessments enable row level security;
alter table public.compliance_reviews enable row level security;

create policy verification_sessions_owner_read on public.verification_sessions for select
  using (profile_id = auth.uid() or (organization_id is not null and app.is_org_member(organization_id, '{owner,manager}'))
         or app.has_staff_role('{compliance,admin,super_admin}'));

-- Records are readable by their subject and by compliance staff. Public badge display goes
-- through server code that only exposes kind + verified status, never evidence.
create policy verification_records_owner_read on public.verification_records for select
  using (profile_id = auth.uid() or (organization_id is not null and app.is_org_member(organization_id))
         or app.has_staff_role('{compliance,admin,super_admin}'));

create policy risk_staff_read on public.risk_assessments for select
  using (app.has_staff_role('{compliance,admin,super_admin}'));

create policy compliance_staff_all on public.compliance_reviews for all
  using (app.has_staff_role('{compliance,admin,super_admin}'))
  with check (app.has_staff_role('{compliance,admin,super_admin}'));
-- Writes to sessions/records happen server-side with the service role after provider webhooks.
