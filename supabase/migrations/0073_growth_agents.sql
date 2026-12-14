-- Growth agents: an AI team for the owner that plans, writes and prepares marketing, outreach,
-- SEO content, seller coaching and demand matching. Every output is a draft the owner approves.
-- Agents never send email or SMS, never post to social networks, never spend money and never
-- touch orders, payments, identity or claims. The owner sends, posts or publishes.

-- 1. The growth team in the existing agent registry (all start switched off).
alter table public.ai_agents add column if not exists auto_daily boolean not null default false;

insert into public.ai_agents (key, name, responsibility, implemented, max_autonomy, approved_tools) values
  ('social', 'Social Media Manager', 'Writes ready-to-post social media posts from real listings and requests, in English and French. The owner posts them.', true, 2, '{growth_draft}'),
  ('matchmaker', 'Demand Matcher', 'Finds unanswered requests and categories with demand but no supply, and prepares nudges for stores that could answer.', true, 2, '{growth_draft,store_tip}'),
  ('community', 'Community and Referrals Manager', 'Plans local community campaigns: group posts, giveaway drives, referral pushes and events.', true, 2, '{growth_draft}'),
  ('seller_coach', 'Seller Success Coach', 'Spots stores that are stuck (no photos, no payouts, no shares, no sales) and writes tips the owner can send to them.', true, 2, '{growth_draft,store_tip}')
on conflict (key) do nothing;

update public.ai_agents set implemented = true, max_autonomy = 2, approved_tools = '{growth_draft}',
  name = 'Growth Director', responsibility = 'Reads the numbers every day and writes the plan: the few things that will move the marketplace most this week.'
  where key = 'orchestrator';
update public.ai_agents set implemented = true, max_autonomy = 2, approved_tools = '{growth_draft,site_page_draft}',
  name = 'SEO and Content Writer', responsibility = 'Drafts town and category landing pages and helpful articles for search engines, in English and French.'
  where key = 'content_seo';
update public.ai_agents set implemented = true, max_autonomy = 2, approved_tools = '{growth_draft,outreach_draft}',
  name = 'Outreach and Partnerships', responsibility = 'Keeps a list of local businesses and groups to invite, and drafts personal invitations the owner sends from their own email.'
  where key = 'growth';
update public.ai_agents set implemented = true, max_autonomy = 2, approved_tools = '{growth_draft}',
  name = 'Market Insights Analyst', responsibility = 'Writes a weekly report on supply, demand, towns and categories, with what to do about it.'
  where key = 'marketplace';

-- 2. What the agents prepare.
create table public.growth_drafts (
  id uuid primary key default gen_random_uuid(),
  agent_key text not null references public.ai_agents (key),
  kind text not null check (kind in ('plan', 'report', 'social_post', 'seo_page', 'blog_post', 'outreach_email', 'store_tip', 'campaign')),
  title text not null check (length(title) between 1 and 200),
  body text not null check (length(body) between 1 and 20000),
  channel text check (channel is null or length(channel) <= 40),
  meta jsonb not null default '{}',
  source text not null check (source in ('ai', 'template')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'published', 'done', 'dismissed')),
  published_ref text check (published_ref is null or length(published_ref) <= 200),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_drafts_open_idx on public.growth_drafts (status, created_at desc);
create index growth_drafts_agent_idx on public.growth_drafts (agent_key, created_at desc);
alter table public.growth_drafts enable row level security;
create policy growth_drafts_staff_read on public.growth_drafts for select using (app.has_staff_role('{admin,super_admin}'));
grant select on public.growth_drafts to authenticated;
grant select, insert on public.growth_drafts to service_role;

-- The owner approves, edits, publishes, finishes or dismisses a draft. Final states stay final.
create or replace function public.decide_growth_draft(p_staff uuid, p_id uuid, p_status text, p_title text default null, p_body text default null, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
declare d growth_drafts%rowtype;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  select * into d from growth_drafts where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if d.status in ('published', 'done', 'dismissed') then raise exception 'already_decided'; end if;
  if p_status not in ('draft', 'approved', 'published', 'done', 'dismissed') then raise exception 'bad_status'; end if;
  if p_status = 'published' and d.status <> 'approved' then raise exception 'approve_first'; end if;
  update growth_drafts set status = p_status,
    title = coalesce(nullif(trim(p_title), ''), title), body = coalesce(nullif(p_body, ''), body),
    published_ref = coalesce(p_ref, published_ref), decided_by = p_staff, decided_at = now(), updated_at = now()
  where id = p_id;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, before_state, after_state)
  values (p_staff, 'staff', 'growth_draft', p_id::text, 'decided', jsonb_build_object('status', d.status), jsonb_build_object('status', p_status, 'ref', p_ref));
end $$;

-- 3. Who to invite. Consent basis is recorded (CASL); "do not contact" is permanent.
create table public.outreach_prospects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  kind text not null default 'other' check (kind in ('rental_business', 'retailer', 'community_group', 'school', 'event_venue', 'media', 'other')),
  city text check (city is null or length(city) <= 60),
  website text check (website is null or length(website) <= 200),
  email text check (email is null or (length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  consent_basis text not null default 'none' check (consent_basis in ('none', 'conspicuously_published', 'existing_relationship', 'express_consent')),
  status text not null default 'new' check (status in ('new', 'contacted', 'replied', 'onboarded', 'not_interested', 'do_not_contact')),
  notes text check (notes is null or length(notes) <= 2000),
  last_contacted_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index outreach_prospects_email_idx on public.outreach_prospects (lower(email)) where email is not null;
alter table public.outreach_prospects enable row level security;
create policy outreach_prospects_staff_read on public.outreach_prospects for select using (app.has_staff_role('{admin,super_admin}'));
grant select on public.outreach_prospects to authenticated;
grant select on public.outreach_prospects to service_role;

create or replace function public.save_outreach_prospect(p_staff uuid, p_id uuid, p_name text, p_kind text, p_city text, p_website text, p_email text,
  p_consent text, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  if p_id is null then
    insert into outreach_prospects (name, kind, city, website, email, consent_basis, notes, created_by)
    values (trim(p_name), coalesce(p_kind, 'other'), nullif(trim(p_city), ''), nullif(trim(p_website), ''), nullif(lower(trim(p_email)), ''), coalesce(p_consent, 'none'), nullif(trim(p_notes), ''), p_staff)
    on conflict (lower(email)) where email is not null do nothing
    returning id into v;
    if v is null then raise exception 'duplicate'; end if;
  else
    update outreach_prospects set name = trim(p_name), kind = coalesce(p_kind, kind), city = nullif(trim(p_city), ''), website = nullif(trim(p_website), ''),
      email = nullif(lower(trim(p_email)), ''), consent_basis = coalesce(p_consent, consent_basis), notes = nullif(trim(p_notes), ''), updated_at = now()
    where id = p_id returning id into v;
    if v is null then raise exception 'not_found'; end if;
  end if;
  return v;
end $$;

create or replace function public.set_prospect_status(p_staff uuid, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare cur text;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  select status into cur from outreach_prospects where id = p_id for update;
  if cur is null then raise exception 'not_found'; end if;
  if cur = 'do_not_contact' then raise exception 'do_not_contact'; end if;
  update outreach_prospects set status = p_status, updated_at = now(),
    last_contacted_at = case when p_status = 'contacted' then now() else last_contacted_at end
  where id = p_id;
end $$;

-- 4. Tips for a store, written by an agent, sent only after the owner approves them.
create table public.store_tips (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  agent_key text not null references public.ai_agents (key),
  title text not null check (length(title) between 2 and 140),
  body text not null check (length(body) between 2 and 1000),
  link text check (link is null or (link ~ '^/[A-Za-z0-9/_?=&.-]*$' and length(link) <= 200)),
  status text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  approved_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index store_tips_org_idx on public.store_tips (organization_id, status, created_at desc);
alter table public.store_tips enable row level security;
create policy store_tips_member_read on public.store_tips for select using (app.is_org_member(organization_id) or app.has_staff_role('{admin,super_admin}'));
grant select on public.store_tips to authenticated;
grant select on public.store_tips to service_role;
create trigger store_tips_no_contact before insert or update on public.store_tips
  for each row execute function app.guard_contact_text('public', 'title', 'body');

create or replace function public.add_store_tip(p_staff uuid, p_org uuid, p_agent text, p_title text, p_body text, p_link text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  if (select count(*) from store_tips where organization_id = p_org and status = 'open') >= 5 then raise exception 'too_many_tips'; end if;
  insert into store_tips (organization_id, agent_key, title, body, link, approved_by)
  values (p_org, p_agent, trim(p_title), trim(p_body), nullif(trim(p_link), ''), p_staff) returning id into v;
  return v;
end $$;

-- Store members mark a tip done or dismiss it.
create or replace function public.set_store_tip_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('done', 'dismissed') then raise exception 'bad_status'; end if;
  update store_tips set status = p_status, updated_at = now() where id = p_id and app.is_org_member(organization_id);
  if not found then raise exception 'not_found' using errcode = '42501'; end if;
end $$;

create or replace function public.set_agent_schedule(p_staff uuid, p_key text, p_auto boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  update ai_agents set auto_daily = p_auto, updated_by = p_staff, updated_at = now() where key = p_key and implemented;
  if not found then raise exception 'not_found'; end if;
end $$;

-- 5. The numbers the agents read. Demo and sandbox rows are left out.
create or replace function public.growth_metrics(p_staff uuid, p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 365));
begin
  -- Null = the daily job (only the service role can call this at all).
  if p_staff is not null and not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('admin', 'super_admin')) then raise exception 'not_authorized'; end if;
  return jsonb_build_object(
    'days', least(greatest(coalesce(p_days, 7), 1), 365),
    'members', (select count(*) from profiles where not is_demo and closed_at is null),
    'members_new', (select count(*) from profiles where not is_demo and created_at >= since),
    'stores', (select count(*) from organizations where not is_demo and status = 'active'),
    'stores_new', (select count(*) from organizations where not is_demo and created_at >= since),
    'stores_payouts', (select count(*) from organizations where not is_demo and status = 'active' and payouts_enabled),
    'listings', (select count(*) from products p join organizations o on o.id = p.organization_id where not p.is_demo and not o.is_demo and p.status = 'published'),
    'listings_new', (select count(*) from products p where not p.is_demo and p.status = 'published' and p.created_at >= since),
    'rent_offers', (select count(*) from product_offers po join products p on p.id = po.product_id where not p.is_demo and p.status = 'published' and po.is_active and po.offer_type = 'rent'),
    'sale_offers', (select count(*) from product_offers po join products p on p.id = po.product_id where not p.is_demo and p.status = 'published' and po.is_active and po.offer_type = 'sale' and coalesce(po.sale_price_cents, 0) > 0),
    'free_offers', (select count(*) from product_offers po join products p on p.id = po.product_id where not p.is_demo and p.status = 'published' and po.is_active and po.offer_type = 'sale' and po.sale_price_cents = 0),
    'orders', (select count(*) from orders where not is_demo and not is_sandbox and status in ('confirmed', 'completed') and created_at >= since),
    'gmv_cents', (select coalesce(sum(subtotal_cents), 0) from orders where not is_demo and not is_sandbox and status in ('confirmed', 'completed') and created_at >= since),
    'requests_open', (select count(*) from item_requests where status = 'open' and expires_at > now()),
    'requests_new', (select count(*) from item_requests where created_at >= since),
    'requests_unanswered', (select count(*) from item_requests r where r.status = 'open' and r.expires_at > now() and not exists (select 1 from request_offers o where o.request_id = r.id)),
    'visits', (select count(*) from share_events where event = 'visit' and occurred_at >= since),
    'shares', (select count(*) from share_events where event = 'share_clicked' and occurred_at >= since),
    'top_channels', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select channel::text as channel, count(*) as n from share_events where event = 'visit' and occurred_at >= since group by channel order by count(*) desc limit 5) x),
    'top_categories', (select coalesce(jsonb_agg(x order by x.listings desc), '[]') from (
      select c.slug, c.name_en, count(p.id) as listings,
        (select count(*) from item_requests r where r.category_id = c.id and r.status = 'open' and r.expires_at > now()) as requests
      from categories c left join products p on p.category_id = c.id and p.status = 'published' and not p.is_demo
      where c.is_enabled group by c.id order by count(p.id) desc limit 12) x),
    'towns', (select coalesce(jsonb_agg(x order by x.stores desc), '[]') from (
      select a.city, count(distinct l.organization_id) as stores from fulfilment_locations l join addresses a on a.id = l.address_id
      join organizations o on o.id = l.organization_id and o.status = 'active' and not o.is_demo
      where l.is_active group by a.city order by count(distinct l.organization_id) desc limit 10) x)
  );
end $$;

revoke all on function public.decide_growth_draft(uuid, uuid, text, text, text, text), public.save_outreach_prospect(uuid, uuid, text, text, text, text, text, text, text),
  public.set_prospect_status(uuid, uuid, text), public.add_store_tip(uuid, uuid, text, text, text, text), public.set_agent_schedule(uuid, text, boolean),
  public.growth_metrics(uuid, int), public.set_store_tip_status(uuid, text) from public, anon, authenticated;
grant execute on function public.decide_growth_draft(uuid, uuid, text, text, text, text), public.save_outreach_prospect(uuid, uuid, text, text, text, text, text, text, text),
  public.set_prospect_status(uuid, uuid, text), public.add_store_tip(uuid, uuid, text, text, text, text), public.set_agent_schedule(uuid, text, boolean),
  public.growth_metrics(uuid, int) to service_role;
grant execute on function public.set_store_tip_status(uuid, text) to authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 73 $$;
