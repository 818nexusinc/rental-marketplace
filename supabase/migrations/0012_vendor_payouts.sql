-- 0012_vendor_payouts.sql
-- Vendor payout onboarding with Stripe Connect (Accounts v2, recipient configuration).
-- Only the server (service role) records the Stripe account and its payout status; vendors can
-- read them for their own store. Webhook deliveries are logged once per event for dedupe/audit.

alter table public.organizations
  add column if not exists stripe_account_sandbox boolean not null default false,
  add column if not exists payout_status text not null default 'not_started',
  add column if not exists payout_details_due boolean not null default false,
  add column if not exists payout_status_checked_at timestamptz;

alter table public.organizations drop constraint if exists organizations_payout_status_check;
alter table public.organizations add constraint organizations_payout_status_check
  check (payout_status in ('not_started', 'pending', 'active', 'restricted', 'rejected', 'unsupported'));

-- payouts_enabled must agree with the Stripe transfer capability.
alter table public.organizations drop constraint if exists organizations_payouts_match_status;
alter table public.organizations add constraint organizations_payouts_match_status
  check (payouts_enabled = (payout_status = 'active' and stripe_account_id is not null));

create or replace function app.guard_organization_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') or app.has_staff_role('{admin,super_admin}') then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.payouts_enabled is distinct from old.payouts_enabled
     or new.stripe_account_id is distinct from old.stripe_account_id
     or new.stripe_account_sandbox is distinct from old.stripe_account_sandbox
     or new.payout_status is distinct from old.payout_status
     or new.payout_details_due is distinct from old.payout_details_due
     or new.payout_status_checked_at is distinct from old.payout_status_checked_at
     or new.kind is distinct from old.kind
     or new.created_by is distinct from old.created_by
     or new.is_demo is distinct from old.is_demo then
    raise exception 'protected_field' using errcode = '42501',
      detail = 'status, payouts, Stripe account, organization kind and creator are platform-controlled';
  end if;
  return new;
end $$;

create table if not exists public.provider_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text not null,
  object_ref text,
  is_sandbox boolean not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (provider, event_id)
);
alter table public.provider_webhook_events enable row level security;
-- No policies: only the service role reads or writes webhook deliveries.
revoke all on public.provider_webhook_events from anon, authenticated;
