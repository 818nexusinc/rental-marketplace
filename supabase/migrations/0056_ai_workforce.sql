-- 0056_ai_workforce.sql
-- AI workforce framework (spec §83-85) and store automations (spec §86-87).
--
-- Agents: a registry of the spec's 23 agent responsibilities with an autonomy level, the most
-- autonomy each may ever have, approved tools, a daily run limit and an on/off switch that
-- staff control. Everything starts OFF. Autonomy is capped at level 2 ("prepare": drafts and
-- proposed actions) in this build: nothing an agent proposes takes effect until a person with
-- the right role approves it, and the change is then made by a deterministic function here,
-- never by the model. Every run is logged; every decision is audited.
--
-- Automations: stores set simple rules (trigger -> message) that run deterministically on
-- order events, without AI. Each rule is versioned and runs at most once per order.

create table public.ai_agents (
  key text primary key,
  name text not null,
  responsibility text not null,
  implemented boolean not null default false,
  enabled boolean not null default false,
  autonomy_level int not null default 1 check (autonomy_level between 0 and 4),
  max_autonomy int not null default 2 check (max_autonomy between 0 and 2),
  approved_tools text[] not null default '{}',
  daily_run_limit int not null default 50 check (daily_run_limit between 0 and 10000),
  escalation text not null default 'Open a staff case; never act on money, identity, claims or accounts.',
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint autonomy_within_cap check (autonomy_level <= max_autonomy),
  constraint only_built_agents_run check (implemented or not enabled)
);
alter table public.ai_agents enable row level security;
create policy ai_agents_read on public.ai_agents for select using (true);
grant select on public.ai_agents to anon, authenticated;
grant select, update on public.ai_agents to service_role;

insert into public.ai_agents (key, name, responsibility, implemented, max_autonomy, approved_tools) values
  ('orchestrator', 'Executive AI Orchestrator', 'Coordinates agents, workflows, priorities and escalations.', false, 1, '{}'),
  ('concierge', 'Commerce Concierge', 'Turns a shopper''s description into search filters; search and prices stay deterministic.', true, 1, '{search_filters}'),
  ('vendor_onboarding', 'Vendor Onboarding Agent', 'Guides vendor registration and configuration.', false, 1, '{}'),
  ('trust', 'Trust and Verification Agent', 'Identifies missing verification requirements and prepares review cases.', false, 1, '{}'),
  ('risk', 'Risk Intelligence Agent', 'Analyzes approved risk signals and recommends controls.', false, 1, '{}'),
  ('insurance_ops', 'Insurance Operations Agent', 'Coordinates insurance eligibility, quotation and documentation workflows.', false, 1, '{}'),
  ('claims', 'Claims Assistant', 'Organizes incident evidence and prepares claims.', false, 1, '{}'),
  ('catalogue', 'Catalogue Intelligence Agent', 'Drafts listings from photos and notes (the listing assistant).', true, 2, '{listing_draft}'),
  ('pricing', 'Pricing Intelligence Agent', 'Recommends rental and sale prices from the store''s own numbers; the store approves each change.', true, 2, '{price_proposal}'),
  ('inventory', 'Inventory Intelligence Agent', 'Monitors availability, stock and replenishment.', false, 1, '{}'),
  ('order_ops', 'Order Operations Agent', 'Coordinates rental and sales order workflows.', false, 1, '{}'),
  ('logistics', 'Logistics Intelligence Agent', 'Compares shipping services and coordinates fulfilment.', false, 1, '{}'),
  ('packaging', 'Packaging Assistant', 'Identifies packaging and missing shipping measurements.', false, 1, '{}'),
  ('returns', 'Rental Return Agent', 'Coordinates returns and identifies inventory conflicts.', false, 1, '{}'),
  ('assets', 'Asset Intelligence Agent', 'Monitors condition, utilization and maintenance.', false, 1, '{}'),
  ('customer_success', 'Customer Success Agent', 'Handles routine customer enquiries and support.', false, 1, '{}'),
  ('vendor_success', 'Vendor Success Agent', 'Summarises a store''s numbers and suggests next steps.', true, 1, '{store_summary}'),
  ('finance_ops', 'Finance Operations Agent', 'Supports reconciliation, settlements and financial exceptions.', false, 1, '{}'),
  ('growth', 'Growth Intelligence Agent', 'Identifies acquisition and growth opportunities.', false, 1, '{}'),
  ('content_seo', 'Content and SEO Agent', 'Creates approved marketing and discovery content.', false, 1, '{}'),
  ('marketplace', 'Marketplace Intelligence Agent', 'Analyzes supply, demand and operations.', false, 1, '{}'),
  ('compliance', 'Compliance Monitoring Agent', 'Identifies expired documentation and policy exceptions.', false, 1, '{}'),
  ('reliability', 'Platform Reliability Agent', 'Monitors integration health and incidents.', false, 1, '{}');

-- Super admins / admins switch agents on or off and set autonomy within the cap.
create or replace function public.set_ai_agent(p_staff uuid, p_key text, p_enabled boolean, p_autonomy int, p_daily_limit int)
returns void
language plpgsql security definer set search_path = public as $$
declare a ai_agents%rowtype;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  select * into a from ai_agents where key = p_key for update;
  if not found then raise exception 'not_found'; end if;
  if p_enabled and not a.implemented then raise exception 'not_built'; end if;
  if p_autonomy < 0 or p_autonomy > a.max_autonomy then raise exception 'autonomy_too_high'; end if;
  update ai_agents set enabled = p_enabled, autonomy_level = p_autonomy, daily_run_limit = greatest(0, least(p_daily_limit, 10000)),
    updated_by = p_staff, updated_at = now() where key = p_key;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, before_state, after_state)
  values (p_staff, 'staff', 'ai_agent', p_key, 'configured',
          jsonb_build_object('enabled', a.enabled, 'autonomy', a.autonomy_level, 'limit', a.daily_run_limit),
          jsonb_build_object('enabled', p_enabled, 'autonomy', p_autonomy, 'limit', p_daily_limit));
end $$;
revoke execute on function public.set_ai_agent(uuid, text, boolean, int, int) from public, anon, authenticated;
grant execute on function public.set_ai_agent(uuid, text, boolean, int, int) to service_role;

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  agent_key text not null references public.ai_agents (key),
  profile_id uuid references public.profiles (id) on delete set null,
  organization_id uuid references public.organizations (id),
  model text,
  status text not null check (status in ('ok', 'refused', 'failed', 'blocked')),
  input_tokens int,
  output_tokens int,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index ai_runs_agent_day_idx on public.ai_runs (agent_key, created_at desc);
alter table public.ai_runs enable row level security;
create policy ai_runs_staff_read on public.ai_runs for select using (app.has_staff_role('{admin,super_admin,compliance}'));
grant select on public.ai_runs to authenticated;
grant select, insert on public.ai_runs to service_role;

-- May this agent run now? (on, autonomy >= needed, under today's limit.)
create or replace function public.ai_agent_allowed(p_key text, p_min_autonomy int default 1)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select a.enabled and a.autonomy_level >= p_min_autonomy
      and (select count(*) from ai_runs r where r.agent_key = a.key and r.created_at > now() - interval '1 day') < a.daily_run_limit
    from ai_agents a where a.key = p_key), false);
$$;
grant execute on function public.ai_agent_allowed(text, int) to service_role;

-- Proposals: what an agent prepared, waiting for a person.
create table public.ai_proposals (
  id uuid primary key default gen_random_uuid(),
  agent_key text not null references public.ai_agents (key),
  organization_id uuid not null references public.organizations (id),
  kind text not null check (kind in ('price_change')),
  subject_id uuid not null,
  payload jsonb not null,
  rationale text not null check (char_length(rationale) <= 1000),
  status text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'expired', 'failed')),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);
create unique index ai_proposals_one_open on public.ai_proposals (agent_key, subject_id, kind) where status = 'proposed';
alter table public.ai_proposals enable row level security;
create policy ai_proposals_members_read on public.ai_proposals for select
  using (app.is_org_member(organization_id, '{owner,manager}') or app.has_staff_role('{admin,super_admin}'));
grant select on public.ai_proposals to authenticated;
grant select, insert, update on public.ai_proposals to service_role;

-- Service role records a price proposal for one listing. Only offers of that store; the new
-- prices must stay within half and double today's price (larger moves are refused).
create or replace function public.propose_price_change(p_offer uuid, p_daily int, p_weekly int, p_sale int, p_rationale text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare o record; v_id uuid;
  within boolean;
begin
  if not public.ai_agent_allowed('pricing', 2) then raise exception 'agent_off'; end if;
  select po.*, p.organization_id, p.status as product_status into o from product_offers po join products p on p.id = po.product_id where po.id = p_offer;
  if o.id is null or not o.is_active or o.product_status <> 'published' then raise exception 'not_found'; end if;
  within := (p_daily is null or (o.daily_rate_cents > 0 and p_daily between o.daily_rate_cents / 2 and o.daily_rate_cents * 2))
        and (p_weekly is null or (coalesce(o.weekly_rate_cents, o.daily_rate_cents * 7) > 0 and p_weekly between coalesce(o.weekly_rate_cents, o.daily_rate_cents * 7) / 2 and coalesce(o.weekly_rate_cents, o.daily_rate_cents * 7) * 2))
        and (p_sale is null or (o.sale_price_cents > 0 and p_sale between o.sale_price_cents / 2 and o.sale_price_cents * 2));
  if not within then raise exception 'out_of_range'; end if;
  if p_daily is null and p_weekly is null and p_sale is null then raise exception 'nothing_to_propose'; end if;
  update ai_proposals set status = 'expired' where subject_id = p_offer and kind = 'price_change' and status = 'proposed';
  insert into ai_proposals (agent_key, organization_id, kind, subject_id, payload, rationale)
  values ('pricing', o.organization_id, 'price_change', p_offer,
          jsonb_strip_nulls(jsonb_build_object('daily_rate_cents', p_daily, 'weekly_rate_cents', p_weekly, 'sale_price_cents', p_sale,
            'was', jsonb_build_object('daily_rate_cents', o.daily_rate_cents, 'weekly_rate_cents', o.weekly_rate_cents, 'sale_price_cents', o.sale_price_cents))),
          left(coalesce(p_rationale, ''), 1000))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.propose_price_change(uuid, int, int, int, text) from public, anon, authenticated;
grant execute on function public.propose_price_change(uuid, int, int, int, text) to service_role;

-- The store's owner or a manager applies or rejects a proposal; applying changes the price
-- through the normal offer row (price history trigger records it).
create or replace function public.decide_ai_proposal(p_id uuid, p_apply boolean)
returns text
language plpgsql security definer set search_path = public as $$
declare pr ai_proposals%rowtype; o record;
begin
  select * into pr from ai_proposals where id = p_id for update;
  if not found or not app.is_org_member(pr.organization_id, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if pr.status <> 'proposed' then raise exception 'already_decided'; end if;
  if pr.expires_at < now() then update ai_proposals set status = 'expired' where id = p_id; return 'expired'; end if;
  if not p_apply then
    update ai_proposals set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = p_id;
    return 'rejected';
  end if;
  select po.* into o from product_offers po where po.id = pr.subject_id for update;
  -- The price must not have changed since the proposal was made.
  if o.daily_rate_cents is distinct from (pr.payload -> 'was' ->> 'daily_rate_cents')::int
     or o.weekly_rate_cents is distinct from (pr.payload -> 'was' ->> 'weekly_rate_cents')::int
     or o.sale_price_cents is distinct from (pr.payload -> 'was' ->> 'sale_price_cents')::int then
    update ai_proposals set status = 'failed', decided_by = auth.uid(), decided_at = now() where id = p_id;
    return 'price_changed';
  end if;
  update product_offers set
    daily_rate_cents = coalesce((pr.payload ->> 'daily_rate_cents')::int, daily_rate_cents),
    weekly_rate_cents = coalesce((pr.payload ->> 'weekly_rate_cents')::int, weekly_rate_cents),
    sale_price_cents = coalesce((pr.payload ->> 'sale_price_cents')::int, sale_price_cents)
  where id = pr.subject_id;
  update ai_proposals set status = 'applied', decided_by = auth.uid(), decided_at = now() where id = p_id;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', pr.organization_id, 'ai_proposal', p_id::text, 'applied', pr.payload);
  return 'applied';
end $$;
revoke execute on function public.decide_ai_proposal(uuid, boolean) from public, anon;
grant execute on function public.decide_ai_proposal(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Store automations (no AI)
-- ---------------------------------------------------------------------------

alter table public.order_messages add column automation_id uuid;

create table public.store_automations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  trigger_event text not null check (trigger_event in ('booking_request_received', 'order_confirmed', 'sale_return_requested')),
  only_kind text check (only_kind in ('rental', 'sale')),
  message text not null check (char_length(message) between 1 and 1000),
  enabled boolean not null default true,
  version int not null default 1,
  created_by uuid not null references public.profiles (id),
  updated_at timestamptz not null default now()
);
create index store_automations_org_idx on public.store_automations (organization_id, trigger_event) where enabled;
alter table public.store_automations enable row level security;
create policy store_automations_members_read on public.store_automations for select using (app.is_org_member(organization_id));
grant select on public.store_automations to authenticated;

create table public.store_automation_runs (
  automation_id uuid not null references public.store_automations (id) on delete cascade,
  vendor_order_id uuid not null references public.vendor_orders (id),
  version int not null,
  status text not null check (status in ('sent', 'skipped')),
  created_at timestamptz not null default now(),
  primary key (automation_id, vendor_order_id)
);
alter table public.store_automation_runs enable row level security;
create policy store_automation_runs_read on public.store_automation_runs for select
  using (exists (select 1 from store_automations a where a.id = automation_id and app.is_org_member(a.organization_id)));
grant select on public.store_automation_runs to authenticated;

create or replace function public.save_store_automation(p_org uuid, p_id uuid, p_trigger text, p_only_kind text, p_message text, p_enabled boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id;
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if coalesce(trim(p_message), '') = '' or char_length(trim(p_message)) > 1000 then raise exception 'invalid_message'; end if;
  if p_id is null then
    if (select count(*) from store_automations where organization_id = p_org) >= 20 then raise exception 'too_many'; end if;
    insert into store_automations (organization_id, trigger_event, only_kind, message, enabled, created_by)
    values (p_org, p_trigger, p_only_kind, trim(p_message), p_enabled, auth.uid()) returning id into v_id;
  else
    update store_automations set trigger_event = p_trigger, only_kind = p_only_kind, message = trim(p_message), enabled = p_enabled,
      version = version + 1, created_by = auth.uid(), updated_at = now()
    where id = p_id and organization_id = p_org;
    if not found then raise exception 'not_found'; end if;
  end if;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'store_automation', v_id::text, case when p_id is null then 'created' else 'updated' end,
          jsonb_build_object('trigger', p_trigger, 'enabled', p_enabled));
  return v_id;
end $$;
revoke execute on function public.save_store_automation(uuid, uuid, text, text, text, boolean) from public, anon;
grant execute on function public.save_store_automation(uuid, uuid, text, text, text, boolean) to authenticated;

create or replace function public.delete_store_automation(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organization_id into v_org from store_automations where id = p_id;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_allowed'; end if;
  delete from store_automations where id = p_id;
end $$;
revoke execute on function public.delete_store_automation(uuid) from public, anon;
grant execute on function public.delete_store_automation(uuid) to authenticated;

-- Runs the store's matching automations for each store on an order, once per rule and order.
-- Messages go into the order conversation from the store (marked as automatic).
create or replace function public.run_store_automations(p_order_id uuid, p_trigger text)
returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_sent int := 0; v_kind text;
begin
  for r in
    select a.*, vo.id as vo_id from vendor_orders vo join store_automations a on a.organization_id = vo.organization_id
    where vo.order_id = p_order_id and a.enabled and a.trigger_event = p_trigger
  loop
    select case when exists (select 1 from order_items oi join rental_bookings rb on rb.order_item_id = oi.id where oi.vendor_order_id = r.vo_id)
                then 'rental' else 'sale' end into v_kind;
    if r.only_kind is not null and r.only_kind <> v_kind then continue; end if;
    begin
      insert into store_automation_runs (automation_id, vendor_order_id, version, status) values (r.id, r.vo_id, r.version, 'sent');
    exception when unique_violation then continue;
    end;
    if not app.conversation_open(r.vo_id) or not exists (select 1 from organization_members m where m.organization_id = r.organization_id and m.profile_id = r.created_by) then
      update store_automation_runs set status = 'skipped' where automation_id = r.id and vendor_order_id = r.vo_id;
      continue;
    end if;
    insert into order_messages (vendor_order_id, author_profile_id, author_side, body, automation_id)
    values (r.vo_id, r.created_by, 'store', r.message, r.id);
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end $$;
revoke execute on function public.run_store_automations(uuid, text) from public, anon, authenticated;
grant execute on function public.run_store_automations(uuid, text) to service_role;
