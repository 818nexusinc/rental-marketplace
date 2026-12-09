-- 0004_orders_protection_money.sql
-- Carts, orders (parent + per-vendor), rental bookings, agreements, inspections, the
-- protection record, deposits, vendor insurance certificates, and the double-entry ledger
-- (spec §23-25, §43-45, §68-74).

-- ---------------------------------------------------------------------------
-- Cart
-- ---------------------------------------------------------------------------

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'checked_out', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index carts_one_open_per_user on public.carts (profile_id) where status = 'open';

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  offer_id uuid not null references public.product_offers (id),
  quantity int not null default 1 check (quantity >= 1),
  rental_start date,
  rental_end date,
  created_at timestamptz not null default now(),
  constraint rental_dates_ordered check (rental_start is null or rental_end > rental_start)
);

-- ---------------------------------------------------------------------------
-- Orders: one parent order per checkout, one vendor order per organization (spec §43).
-- ---------------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('RM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  customer_profile_id uuid not null references public.profiles (id),
  currency char(3) not null default 'CAD',
  subtotal_cents int not null default 0,
  fees_cents int not null default 0,
  tax_cents int not null default 0,
  deposit_hold_cents int not null default 0,
  total_charged_cents int not null default 0,  -- excludes deposit holds, which are authorizations
  status text not null default 'pending_payment'
    check (status in ('pending_verification', 'pending_payment', 'confirmed', 'partially_fulfilled', 'completed', 'cancelled')),
  billing_address_snapshot_id uuid references public.address_snapshots (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_customer_idx on public.orders (customer_profile_id, created_at desc);
create trigger orders_touch before update on public.orders
  for each row execute function app.touch_updated_at();

create type public.fulfilment_method as enum ('pickup', 'local_delivery', 'courier');

create table public.vendor_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  organization_id uuid not null references public.organizations (id),
  location_id uuid references public.fulfilment_locations (id),
  fulfilment_method public.fulfilment_method not null default 'pickup',
  delivery_address_snapshot_id uuid references public.address_snapshots (id),
  delivery_fee_cents int not null default 0,
  commission_cents int not null default 0,
  origin text not null default 'marketplace' check (origin in ('marketplace', 'storefront', 'phone', 'walk_in', 'imported')),
  created_at timestamptz not null default now(),
  unique (order_id, organization_id)
);
create index vendor_orders_org_idx on public.vendor_orders (organization_id, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null references public.vendor_orders (id) on delete cascade,
  offer_id uuid not null references public.product_offers (id),
  offer_type public.offer_type not null,
  quantity int not null check (quantity >= 1),
  price_snapshot jsonb not null,           -- the exact offer and breakdown used at checkout
  line_subtotal_cents int not null,
  deposit_cents int not null default 0,
  tax_cents int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.reservations
  add constraint reservations_order_item_fk foreign key (order_item_id) references public.order_items (id);

-- Separate lifecycles for rentals and sales (spec §44).
create type public.rental_status as enum (
  'requested', 'pending_verification', 'pending_protection', 'pending_payment', 'confirmed', 'preparing',
  'dispatched', 'active', 'return_due', 'return_in_transit', 'returned', 'inspection_pending',
  'completed', 'disputed', 'cancelled'
);
create type public.sale_status as enum (
  'pending_payment', 'confirmed', 'processing', 'picking', 'packed', 'shipped', 'delivered',
  'completed', 'return_requested', 'returned', 'refunded', 'cancelled'
);

create table public.rental_bookings (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references public.order_items (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.rental_status not null default 'requested',
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  constraint booking_dates_ordered check (ends_at > starts_at)
);

create table public.sale_fulfilments (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references public.order_items (id) on delete cascade,
  status public.sale_status not null default 'pending_payment',
  created_at timestamptz not null default now()
);

-- Append-only status history for both lifecycles.
create table public.order_status_history (
  id bigint generated always as identity primary key,
  subject_type text not null check (subject_type in ('order', 'rental_booking', 'sale_fulfilment')),
  subject_id uuid not null,
  from_status text,
  to_status text not null,
  actor_profile_id uuid references public.profiles (id),
  actor_kind text not null default 'user',
  note text,
  created_at timestamptz not null default now()
);
create index order_status_history_subject_idx on public.order_status_history (subject_type, subject_id, created_at);
create trigger order_status_history_append_only before update or delete on public.order_status_history
  for each row execute function app.forbid_mutation();

-- ---------------------------------------------------------------------------
-- Agreements (spec §45). Templates stay 'draft' until legal approval; draft templates
-- can be accepted only in demo/sandbox orders.
-- ---------------------------------------------------------------------------

create table public.agreement_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('platform_terms', 'rental_agreement', 'purchase_terms', 'deposit_terms', 'vendor_agreement', 'privacy_policy')),
  locale text not null check (locale in ('en-CA', 'fr-CA')),
  version text not null,
  body_markdown text not null,
  legal_status text not null default 'draft' check (legal_status in ('draft', 'legal_approved', 'retired')),
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (kind, locale, version)
);

create table public.agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.agreement_templates (id),
  profile_id uuid not null references public.profiles (id),
  order_id uuid references public.orders (id),
  transaction_snapshot jsonb,
  accepted_at timestamptz not null default now(),
  ip_address inet,
  user_agent text
);
create trigger agreement_acceptances_append_only before update or delete on public.agreement_acceptances
  for each row execute function app.forbid_mutation();

-- ---------------------------------------------------------------------------
-- Inspections (spec §26). AI findings are suggestions; a human confirms.
-- ---------------------------------------------------------------------------

create table public.inspections (
  id uuid primary key default gen_random_uuid(),
  rental_booking_id uuid references public.rental_bookings (id),
  asset_id uuid references public.assets (id),
  stage text not null check (stage in ('pre_rental', 'dispatch', 'customer_receipt', 'return', 'damage', 'maintenance', 'retail_return')),
  checklist jsonb not null default '{}',
  condition_notes text,
  ai_suggestions jsonb,                     -- never treated as conclusive
  confirmed_by_profile_id uuid references public.profiles (id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.inspection_photos (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  storage_path text not null,
  sha256 text not null,                      -- evidence integrity
  captured_at timestamptz not null,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Protection (spec §24-25). Deposits, insurance and waivers are separate mechanisms.
-- ---------------------------------------------------------------------------

create type public.protection_status as enum (
  'not_required', 'unavailable', 'quote_available', 'selected', 'coverage_pending', 'coverage_active',
  'coverage_expired', 'coverage_cancelled', 'under_review', 'claim_submitted', 'claim_resolved'
);

create table public.protection_records (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null unique references public.vendor_orders (id) on delete cascade,
  insurance_status public.protection_status not null default 'unavailable',
  insurance_provider text,
  insurance_policy_ref text,
  coverage_terms_snapshot jsonb,
  coverage_confirmed_at timestamptz,
  has_security_deposit boolean not null default false,
  has_damage_waiver boolean not null default false,
  updated_at timestamptz not null default now(),
  -- Coverage is never "active" without an authoritative confirmation (spec §23).
  constraint active_requires_confirmation check (
    insurance_status <> 'coverage_active' or (coverage_confirmed_at is not null and insurance_policy_ref is not null)
  ),
  constraint damage_waiver_disabled check (has_damage_waiver = false)  -- off until legal review
);
create trigger protection_records_touch before update on public.protection_records
  for each row execute function app.touch_updated_at();

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null references public.vendor_orders (id),
  amount_cents int not null check (amount_cents > 0),
  method text not null check (method in ('card_authorization', 'charge_and_refund')),
  stripe_payment_intent_id text unique,
  status text not null default 'pending'
    check (status in ('pending', 'authorized', 'reauthorization_needed', 'released', 'partially_captured', 'captured', 'failed')),
  authorization_expires_at timestamptz,
  captured_cents int not null default 0,
  -- Capturing any amount needs a human decision backed by inspection evidence (spec §24).
  capture_approved_by uuid references public.profiles (id),
  capture_evidence_inspection_id uuid references public.inspections (id),
  created_at timestamptz not null default now(),
  constraint capture_needs_approval check (captured_cents = 0 or (capture_approved_by is not null and capture_evidence_inspection_id is not null))
);

create table public.vendor_insurance_certificates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  coverage_type text not null check (coverage_type in ('commercial_liability', 'product_liability', 'equipment', 'rental_business', 'commercial_vehicle', 'cargo', 'other')),
  insured_legal_name text not null,
  insurer_name text not null,
  policy_number text not null,
  limit_cents bigint,
  effective_on date not null,
  expires_on date not null,
  document_path text not null,
  extracted_fields jsonb,                   -- AI extraction, for reviewer convenience only
  review_status text not null default 'pending' check (review_status in ('pending', 'verified', 'rejected', 'expired')),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint certificate_dates check (expires_on > effective_on)
);
create index vendor_insurance_expiry_idx on public.vendor_insurance_certificates (expires_on) where review_status = 'verified';

-- ---------------------------------------------------------------------------
-- Payments and double-entry ledger (spec §68-74)
-- ---------------------------------------------------------------------------

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  stripe_payment_intent_id text unique,
  amount_cents int not null,
  currency char(3) not null default 'CAD',
  status text not null check (status in ('requires_action', 'processing', 'succeeded', 'failed', 'canceled')),
  is_sandbox boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id),
  amount_cents int not null check (amount_cents > 0),
  reason text not null,
  stripe_refund_id text unique,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  approved_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create type public.ledger_account_type as enum ('asset', 'liability', 'revenue', 'expense', 'equity');

create table public.ledger_accounts (
  code text primary key,
  name text not null,
  type public.ledger_account_type not null,
  organization_id uuid references public.organizations (id),  -- vendor sub-ledgers
  description text
);

insert into public.ledger_accounts (code, name, type, description) values
  ('1000', 'Stripe balance', 'asset', 'Funds held in the platform Stripe balance'),
  ('2000', 'Vendor payables', 'liability', 'Earnings owed to vendors, not platform revenue'),
  ('2100', 'Customer deposits held', 'liability', 'Refundable security deposits; never revenue (spec §69)'),
  ('2200', 'GST/HST payable', 'liability', null),
  ('2210', 'PST/QST payable', 'liability', null),
  ('2300', 'Third-party insurance premiums payable', 'liability', 'Premiums collected for insurers; not revenue (spec §28)'),
  ('4000', 'Rental commission revenue', 'revenue', null),
  ('4010', 'Sales commission revenue', 'revenue', null),
  ('4100', 'Delivery fee revenue', 'revenue', null),
  ('5000', 'Payment processing fees', 'expense', null),
  ('5100', 'Refunds and goodwill', 'expense', null);

create table public.ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  description text not null,
  source_type text not null,
  source_id text not null,
  reverses_transaction_id uuid references public.ledger_transactions (id),
  is_sandbox boolean not null default true,
  unique (source_type, source_id)   -- one posting per source event: idempotent webhook handling
);

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references public.ledger_transactions (id),
  account_code text not null references public.ledger_accounts (code),
  organization_id uuid references public.organizations (id),
  debit_cents bigint not null default 0 check (debit_cents >= 0),
  credit_cents bigint not null default 0 check (credit_cents >= 0),
  constraint one_side check ((debit_cents = 0) <> (credit_cents = 0))
);
create index ledger_entries_tx_idx on public.ledger_entries (transaction_id);
create index ledger_entries_org_idx on public.ledger_entries (organization_id, account_code);

create trigger ledger_transactions_append_only before update or delete on public.ledger_transactions
  for each row execute function app.forbid_mutation();
create trigger ledger_entries_append_only before update or delete on public.ledger_entries
  for each row execute function app.forbid_mutation();

-- Every transaction must balance. Checked at commit so all lines can be inserted first.
create or replace function app.check_ledger_balanced() returns trigger
language plpgsql as $$
declare
  v_debits bigint;
  v_credits bigint;
begin
  select coalesce(sum(debit_cents), 0), coalesce(sum(credit_cents), 0)
    into v_debits, v_credits
  from public.ledger_entries where transaction_id = new.transaction_id;
  if v_debits <> v_credits then
    raise exception 'ledger transaction % unbalanced: debits % credits %', new.transaction_id, v_debits, v_credits;
  end if;
  return null;
end $$;

create constraint trigger ledger_entries_balanced after insert on public.ledger_entries
  deferrable initially deferred
  for each row execute function app.check_ledger_balanced();

create table public.vendor_settlements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  period_start date not null,
  period_end date not null,
  gross_cents bigint not null,
  commission_cents bigint not null,
  adjustments_cents bigint not null default 0,
  net_payout_cents bigint not null,
  stripe_transfer_id text unique,
  status text not null default 'calculated' check (status in ('calculated', 'approved', 'paid', 'failed')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Exceptions (spec §91): one queue for anything a human must look at.
-- ---------------------------------------------------------------------------

create table public.exception_items (
  id uuid primary key default gen_random_uuid(),
  source text not null,                       -- 'payments', 'inventory', 'verification', ...
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  title text not null,
  related_type text,
  related_id text,
  recommended_action text,
  evidence jsonb not null default '{}',
  assigned_to uuid references public.profiles (id),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'dismissed')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index exception_items_open_idx on public.exception_items (severity, created_at) where status in ('open', 'in_progress');

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.vendor_orders enable row level security;
alter table public.order_items enable row level security;
alter table public.rental_bookings enable row level security;
alter table public.sale_fulfilments enable row level security;
alter table public.order_status_history enable row level security;
alter table public.agreement_templates enable row level security;
alter table public.agreement_acceptances enable row level security;
alter table public.inspections enable row level security;
alter table public.inspection_photos enable row level security;
alter table public.protection_records enable row level security;
alter table public.deposits enable row level security;
alter table public.vendor_insurance_certificates enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.ledger_accounts enable row level security;
alter table public.ledger_transactions enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.vendor_settlements enable row level security;
alter table public.exception_items enable row level security;

create policy carts_owner_all on public.carts for all
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy cart_items_owner_all on public.cart_items for all
  using (exists (select 1 from public.carts c where c.id = cart_id and c.profile_id = auth.uid()))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.profile_id = auth.uid()));

-- Customers see their orders; vendors see only their own vendor orders, never another vendor's (spec §105 #33).
-- Helpers are security definer so the orders <-> vendor_orders policies do not recurse.
create or replace function app.is_order_customer(p_order_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order_id and o.customer_profile_id = auth.uid());
$$;

create or replace function app.is_order_vendor(p_order_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vendor_orders vo where vo.order_id = p_order_id and app.is_org_member(vo.organization_id));
$$;

create policy orders_read on public.orders for select
  using (customer_profile_id = auth.uid() or app.is_order_vendor(orders.id)
         or app.has_staff_role('{support,finance,admin,super_admin}'));
create policy vendor_orders_read on public.vendor_orders for select
  using (app.is_org_member(organization_id) or app.is_order_customer(order_id)
         or app.has_staff_role('{support,finance,admin,super_admin}'));
create policy order_items_read on public.order_items for select
  using (exists (select 1 from public.vendor_orders vo
                 where vo.id = vendor_order_id
                   and (app.is_org_member(vo.organization_id) or app.is_order_customer(vo.order_id)
                        or app.has_staff_role('{support,finance,admin,super_admin}'))));
create policy rental_bookings_read on public.rental_bookings for select
  using (exists (select 1 from public.order_items oi join public.vendor_orders vo on vo.id = oi.vendor_order_id
                 join public.orders o on o.id = vo.order_id
                 where oi.id = order_item_id and (app.is_org_member(vo.organization_id) or o.customer_profile_id = auth.uid())));
create policy sale_fulfilments_read on public.sale_fulfilments for select
  using (exists (select 1 from public.order_items oi join public.vendor_orders vo on vo.id = oi.vendor_order_id
                 join public.orders o on o.id = vo.order_id
                 where oi.id = order_item_id and (app.is_org_member(vo.organization_id) or o.customer_profile_id = auth.uid())));

create policy agreement_templates_read on public.agreement_templates for select using (true);
create policy agreement_acceptances_own on public.agreement_acceptances for select
  using (profile_id = auth.uid() or app.has_staff_role('{compliance,admin,super_admin}'));

create policy protection_read on public.protection_records for select
  using (exists (select 1 from public.vendor_orders vo join public.orders o on o.id = vo.order_id
                 where vo.id = vendor_order_id and (app.is_org_member(vo.organization_id) or o.customer_profile_id = auth.uid()
                                                    or app.has_staff_role('{insurance_ops,claims_reviewer,admin,super_admin}'))));

-- Insurance documents: org owners/managers and insurance staff only (spec §29).
create policy vendor_insurance_read on public.vendor_insurance_certificates for select
  using (app.is_org_member(organization_id, '{owner,manager}') or app.has_staff_role('{insurance_ops,compliance,super_admin}'));
create policy vendor_insurance_submit on public.vendor_insurance_certificates for insert
  with check (app.is_org_member(organization_id, '{owner,manager}') and review_status = 'pending');

create policy ledger_accounts_staff on public.ledger_accounts for select using (app.has_staff_role('{finance,admin,super_admin}'));
create policy ledger_tx_staff on public.ledger_transactions for select using (app.has_staff_role('{finance,admin,super_admin}'));
create policy ledger_entries_read on public.ledger_entries for select
  using (app.has_staff_role('{finance,admin,super_admin}') or (organization_id is not null and app.is_org_member(organization_id, '{owner,finance}')));
create policy settlements_read on public.vendor_settlements for select
  using (app.is_org_member(organization_id, '{owner,finance}') or app.has_staff_role('{finance,admin,super_admin}'));

create policy exceptions_staff on public.exception_items for all
  using (app.has_staff_role('{support,compliance,finance,insurance_ops,admin,super_admin}'))
  with check (app.has_staff_role('{support,compliance,finance,insurance_ops,admin,super_admin}'));
-- payments, refunds, deposits, inspections, status history: written by server code with the
-- service role; read access is exposed through server-side queries scoped by the policies above.
