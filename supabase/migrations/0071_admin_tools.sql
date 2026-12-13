-- 0071_admin_tools.sql
-- Admin tools (2026-12-13 feature build): approval settings and queues, store sign-up limits,
-- commission per category and per store plan, store plans (NOT charged: paid features are off),
-- custom store sign-up questions, account suspension, an audited read-only support view of a
-- store, and reports.

create table public.platform_settings (
  key text primary key check (key in ('review_all_listings', 'review_new_stores', 'max_new_stores_per_day', 'store_plans_billing')),
  value jsonb not null,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (key, value) values
  ('review_all_listings', 'false'), ('review_new_stores', 'false'), ('max_new_stores_per_day', '3'), ('store_plans_billing', '"off"');
alter table public.platform_settings enable row level security;
create policy platform_settings_read on public.platform_settings for select using (true);
revoke insert, update, delete on public.platform_settings from anon, authenticated;
grant select on public.platform_settings to anon, authenticated;

create or replace function app.setting(p_key text) returns jsonb language sql stable security definer set search_path = public as $$
  select value from platform_settings where key = p_key
$$;

create or replace function public.save_platform_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  -- Turning store-plan billing on is a founder decision (charging stores); it isn't possible here.
  if p_key = 'store_plans_billing' and p_value <> '"off"' then raise exception 'billing_needs_founder'; end if;
  update platform_settings set value = p_value, updated_by = auth.uid(), updated_at = now() where key = p_key;
  if not found then raise exception 'unknown_setting'; end if;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'staff', 'platform_setting', p_key, 'platform_setting_updated', p_value);
end $$;
revoke all on function public.save_platform_setting(text, jsonb) from public, anon;
grant execute on function public.save_platform_setting(text, jsonb) to authenticated;

-- Listing approval: categories that need review (0005), or every listing when switched on.
create or replace function app.enforce_listing_review() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published')
     and (exists (select 1 from public.categories c where c.id = new.category_id and c.listing_review_required)
          or coalesce((app.setting('review_all_listings'))::text, 'false') = 'true')
     and not app.has_staff_role('{compliance,admin,super_admin}')
     and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    new.status := 'pending_review';
  end if;
  return new;
end $$;

create table public.listing_reviews (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products (id) on delete cascade,
  decided_by uuid not null references public.profiles (id),
  approved boolean not null,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now()
);
alter table public.listing_reviews enable row level security;
create policy listing_reviews_read on public.listing_reviews for select using (
  app.has_staff_role('{support,compliance,admin,super_admin}')
  or exists (select 1 from products p where p.id = product_id and app.is_org_member(p.organization_id)));
revoke all on public.listing_reviews from anon;
revoke insert, update, delete on public.listing_reviews from authenticated;

create or replace function public.review_listing(p_product uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{compliance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update products set status = case when p_approve then 'published' else 'rejected' end where id = p_product and status = 'pending_review';
  if not found then raise exception 'not_pending'; end if;
  insert into listing_reviews (product_id, decided_by, approved, note) values (p_product, auth.uid(), p_approve, nullif(trim(p_note), ''));
end $$;

-- Store approval and sign-up limit. New stores start as 'onboarding' when approval is on.
create or replace function app.new_store_rules() returns trigger language plpgsql security definer set search_path = public as $$
declare v_max int := coalesce((app.setting('max_new_stores_per_day'))::text::int, 3);
begin
  if new.created_by is not null and (select count(*) from organizations o where o.created_by = new.created_by and o.created_at > now() - interval '1 day') >= v_max then
    raise exception 'too_many_stores' using errcode = 'P0001';
  end if;
  if coalesce((app.setting('review_new_stores'))::text, 'false') = 'true' and new.status = 'active' then
    new.status := 'onboarding';
  end if;
  return new;
end $$;
create trigger organizations_new_store_rules before insert on public.organizations for each row execute function app.new_store_rules();

create or replace function public.decide_store(p_org uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{compliance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update organizations set status = case when p_approve then 'active' else 'restricted' end where id = p_org and status = 'onboarding';
  if not found then raise exception 'not_pending'; end if;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'staff', p_org, 'organization', p_org::text, case when p_approve then 'store_approved' else 'store_declined' end, jsonb_build_object('note', p_note));
end $$;

-- Commission: store plan, else category, else the platform default (10%). In basis points.
-- categories.commission_bps already exists (0003, default 10% since 0016) and is now used.
create table public.store_plans (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (length(name_en) between 2 and 40),
  name_fr text not null check (length(name_fr) between 2 and 40),
  monthly_price_cents int not null default 0 check (monthly_price_cents >= 0),
  commission_bps smallint check (commission_bps between 0 and 3000),
  max_listings int check (max_listings > 0),
  description_en text check (length(description_en) <= 300),
  description_fr text check (length(description_fr) <= 300),
  is_active boolean not null default true,
  sort smallint not null default 0
);
alter table public.store_plans enable row level security;
create policy store_plans_read on public.store_plans for select using (is_active or app.has_staff_role('{admin,super_admin,finance}'));
revoke insert, update, delete on public.store_plans from anon, authenticated;
grant select on public.store_plans to anon, authenticated;
alter table public.organizations add column plan_id uuid references public.store_plans (id);
grant select (plan_id) on public.organizations to anon, authenticated;

create or replace function public.commission_bps_for(p_share_code text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sp.commission_bps, c.commission_bps, 1000)::int
  from products p join categories c on c.id = p.category_id join organizations o on o.id = p.organization_id
  left join store_plans sp on sp.id = o.plan_id and sp.is_active
  where p.share_code = p_share_code
$$;
grant execute on function public.commission_bps_for(text) to service_role, authenticated, anon;

create or replace function public.save_store_plan(p_id uuid, p_name_en text, p_name_fr text, p_price int, p_bps smallint, p_max int, p_desc_en text, p_desc_fr text, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_id is null then
    insert into store_plans (name_en, name_fr, monthly_price_cents, commission_bps, max_listings, description_en, description_fr, is_active)
    values (p_name_en, p_name_fr, coalesce(p_price, 0), p_bps, p_max, nullif(p_desc_en, ''), nullif(p_desc_fr, ''), p_active) returning id into v;
  else
    update store_plans set name_en = p_name_en, name_fr = p_name_fr, monthly_price_cents = coalesce(p_price, 0), commission_bps = p_bps, max_listings = p_max,
      description_en = nullif(p_desc_en, ''), description_fr = nullif(p_desc_fr, ''), is_active = p_active where id = p_id returning id into v;
  end if;
  return v;
end $$;

-- Staff put a store on a plan (billing is off, so no charge happens).
create or replace function public.set_store_plan(p_org uuid, p_plan uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin,finance}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update organizations set plan_id = p_plan where id = p_org;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'staff', p_org, 'organization', p_org::text, 'plan_set', jsonb_build_object('plan', p_plan));
end $$;

create or replace function public.set_category_commission(p_category text, p_bps smallint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin,finance}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update categories set commission_bps = p_bps where slug = p_category;
end $$;

-- A plan's listing limit holds at publish time.
create or replace function app.enforce_plan_listing_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare v_max int;
begin
  if new.status in ('published', 'pending_review') and (tg_op = 'INSERT' or old.status not in ('published', 'pending_review')) then
    select sp.max_listings into v_max from organizations o join store_plans sp on sp.id = o.plan_id where o.id = new.organization_id;
    if v_max is not null and (select count(*) from products p where p.organization_id = new.organization_id and p.status in ('published', 'pending_review') and p.id <> new.id) >= v_max then
      raise exception 'plan_listing_limit' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger products_plan_listing_limit before insert or update of status on public.products for each row execute function app.enforce_plan_listing_limit();

-- Custom store sign-up questions ----------------------------------------------------------------
create table public.signup_questions (
  id uuid primary key default gen_random_uuid(),
  label_en text not null check (length(label_en) between 3 and 140),
  label_fr text not null check (length(label_fr) between 3 and 140),
  kind text not null check (kind in ('text', 'select', 'checkbox')),
  options text[] not null default '{}',
  required boolean not null default false,
  is_active boolean not null default true,
  sort smallint not null default 0
);
create table public.store_signup_answers (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  question_id uuid not null references public.signup_questions (id) on delete cascade,
  answer text not null check (length(answer) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (organization_id, question_id)
);
alter table public.signup_questions enable row level security;
alter table public.store_signup_answers enable row level security;
create policy signup_questions_read on public.signup_questions for select using (is_active or app.has_staff_role('{admin,super_admin}'));
create policy signup_answers_read on public.store_signup_answers for select using (app.is_org_member(organization_id) or app.has_staff_role('{support,compliance,admin,super_admin}'));
revoke insert, update, delete on public.signup_questions, public.store_signup_answers from anon, authenticated;
revoke all on public.store_signup_answers from anon;
grant select on public.signup_questions to anon, authenticated;
create trigger store_signup_answers_contact before insert or update on public.store_signup_answers for each row execute function app.guard_contact_text('public', 'answer');

create or replace function public.save_signup_question(p_id uuid, p_label_en text, p_label_fr text, p_kind text, p_options text[], p_required boolean, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_id is null then
    insert into signup_questions (label_en, label_fr, kind, options, required, is_active) values (p_label_en, p_label_fr, p_kind, coalesce(p_options, '{}'), p_required, p_active);
  else
    update signup_questions set label_en = p_label_en, label_fr = p_label_fr, kind = p_kind, options = coalesce(p_options, '{}'), required = p_required, is_active = p_active where id = p_id;
  end if;
end $$;

create or replace function public.answer_signup_questions(p_org uuid, p_answers jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare q record;
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  for q in select * from signup_questions where is_active loop
    if p_answers ? q.id::text and length(trim(p_answers ->> q.id::text)) > 0 then
      if q.kind = 'select' and not ((p_answers ->> q.id::text) = any (q.options)) then raise exception 'invalid_answer'; end if;
      insert into store_signup_answers (organization_id, question_id, answer) values (p_org, q.id, left(trim(p_answers ->> q.id::text), 1000))
      on conflict (organization_id, question_id) do update set answer = excluded.answer, updated_at = now();
    end if;
  end loop;
end $$;

-- Account suspension ----------------------------------------------------------------------------
alter table public.profiles add column suspended_at timestamptz, add column suspended_reason text check (length(suspended_reason) <= 500);

create or replace function public.suspend_user(p_profile uuid, p_suspend boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{support,compliance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_profile = auth.uid() then raise exception 'not_yourself'; end if;
  update profiles set suspended_at = case when p_suspend then now() end, suspended_reason = case when p_suspend then nullif(trim(p_reason), '') end where id = p_profile;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'staff', 'profile', p_profile::text, case when p_suspend then 'user_suspended' else 'user_restored' end, jsonb_build_object('reason', p_reason));
end $$;

-- Suspended accounts can't place orders or publish listings.
create or replace function app.block_suspended_orders() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.customer_profile_id and suspended_at is not null) then raise exception 'account_suspended' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger orders_block_suspended before insert on public.orders for each row execute function app.block_suspended_orders();

create or replace function app.block_suspended_publish() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('published', 'pending_review') and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and exists (select 1 from profiles where id = auth.uid() and suspended_at is not null) then
    raise exception 'account_suspended' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger products_block_suspended before insert or update of status on public.products for each row execute function app.block_suspended_publish();

-- Read-only support view ------------------------------------------------------------------------
create table public.staff_support_views (
  id bigint generated always as identity primary key,
  staff_profile_id uuid not null references public.profiles (id),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  reason text not null check (length(reason) between 5 and 300),
  created_at timestamptz not null default now()
);
alter table public.staff_support_views enable row level security;
-- The store sees every time staff looked at it, and why.
create policy support_views_read on public.staff_support_views for select using (app.is_org_member(organization_id) or app.has_staff_role('{admin,super_admin}'));
revoke all on public.staff_support_views from anon;
revoke insert, update, delete on public.staff_support_views from authenticated;
create trigger staff_support_views_append_only before update or delete on public.staff_support_views for each row execute function app.forbid_mutation();

create or replace function public.open_support_view(p_org uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{support,compliance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  insert into staff_support_views (staff_profile_id, organization_id, reason) values (auth.uid(), p_org, trim(p_reason));
end $$;

-- Reports (staff) -------------------------------------------------------------------------------
create or replace function app.require_reports() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not app.has_staff_role('{finance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
end $$;

create or replace function public.report_sales(p_days int)
returns table (orders int, gross_cents bigint, commission_cents bigint, fees_cents bigint, tax_cents bigint, refunded_cents bigint, cancelled int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform app.require_reports();
  return query
  select count(*) filter (where o.status in ('confirmed', 'completed'))::int,
         coalesce(sum(o.subtotal_cents) filter (where o.status in ('confirmed', 'completed')), 0),
         coalesce((select sum(vo.commission_cents) from vendor_orders vo join orders o2 on o2.id = vo.order_id where o2.created_at > now() - make_interval(days => p_days) and o2.status in ('confirmed', 'completed') and not o2.is_sandbox), 0),
         coalesce(sum(o.fees_cents) filter (where o.status in ('confirmed', 'completed')), 0),
         coalesce(sum(o.tax_cents) filter (where o.status in ('confirmed', 'completed')), 0),
         coalesce((select sum(r.amount_cents) from refunds r join payments p on p.id = r.payment_id join orders o3 on o3.id = p.order_id where r.status = 'succeeded' and o3.created_at > now() - make_interval(days => p_days) and not o3.is_sandbox), 0),
         count(*) filter (where o.status = 'cancelled')::int
  from orders o where o.created_at > now() - make_interval(days => p_days) and not o.is_sandbox;
end $$;

create or replace function public.report_products(p_days int)
returns table (share_code text, title text, store text, orders int, revenue_cents bigint, refunds int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform app.require_reports();
  return query
  select p.share_code, p.title, org.display_name, count(distinct o.id)::int, coalesce(sum(oi.line_subtotal_cents), 0)::bigint,
         count(distinct r.id)::int
  from products p join organizations org on org.id = p.organization_id
  join product_offers po on po.product_id = p.id join order_items oi on oi.offer_id = po.id
  join vendor_orders vo on vo.id = oi.vendor_order_id join orders o on o.id = vo.order_id and o.status in ('confirmed', 'completed', 'cancelled') and not o.is_sandbox
  left join payments pay on pay.order_id = o.id left join refunds r on r.payment_id = pay.id and r.status = 'succeeded'
  where o.created_at > now() - make_interval(days => p_days)
  group by p.share_code, p.title, org.display_name order by 5 desc limit 200;
end $$;

create or replace function public.report_stores(p_days int)
returns table (organization_id uuid, store text, status text, listings int, orders int, revenue_cents bigint, cancellations int, rating numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform app.require_reports();
  return query
  select org.id, org.display_name, org.status,
         (select count(*) from products p where p.organization_id = org.id and p.status = 'published')::int,
         count(distinct o.id) filter (where o.status in ('confirmed', 'completed'))::int,
         coalesce(sum(vo.commission_cents * 0 + (select coalesce(sum(oi.line_subtotal_cents), 0) from order_items oi where oi.vendor_order_id = vo.id)) filter (where o.status in ('confirmed', 'completed')), 0)::bigint,
         count(distinct o.id) filter (where o.status = 'cancelled')::int,
         (select round(avg(sr.rating)::numeric, 2) from store_reviews sr where sr.organization_id = org.id)
  from organizations org
  left join vendor_orders vo on vo.organization_id = org.id
  left join orders o on o.id = vo.order_id and o.created_at > now() - make_interval(days => p_days) and not o.is_sandbox
  group by org.id, org.display_name, org.status order by 6 desc limit 300;
end $$;

create or replace function public.report_users(p_days int)
returns table (profile_id uuid, display_name text, joined date, orders int, spent_cents bigint, points int, suspended boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform app.require_reports();
  return query
  select pr.id, pr.display_name, pr.created_at::date,
         count(o.id) filter (where o.status in ('confirmed', 'completed'))::int,
         coalesce(sum(o.total_charged_cents) filter (where o.status in ('confirmed', 'completed')), 0)::bigint,
         (select coalesce(sum(rp.delta), 0)::int from reward_points rp where rp.profile_id = pr.id),
         pr.suspended_at is not null
  from profiles pr left join orders o on o.customer_profile_id = pr.id and o.created_at > now() - make_interval(days => p_days) and not o.is_sandbox
  group by pr.id order by 5 desc limit 300;
end $$;

create or replace function public.report_inventory()
returns table (listings int, rental_units int, sale_units int, sale_value_cents bigint, pending_review int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform app.require_reports();
  return query
  select (select count(*) from products where status = 'published')::int,
         (select coalesce(sum(ip.quantity_on_hand), 0) from inventory_pools ip join products p on p.id = ip.product_id and p.status = 'published'
          join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active)::int,
         (select coalesce(sum(ip.quantity_on_hand), 0) from inventory_pools ip join products p on p.id = ip.product_id and p.status = 'published'
          join product_offers po on po.product_id = p.id and po.offer_type = 'sale' and po.is_active and po.sale_price_cents > 0)::int,
         (select coalesce(sum(ip.quantity_on_hand::bigint * po.sale_price_cents), 0) from inventory_pools ip join products p on p.id = ip.product_id and p.status = 'published'
          join product_offers po on po.product_id = p.id and po.offer_type = 'sale' and po.is_active)::bigint,
         (select count(*) from products where status = 'pending_review')::int;
end $$;

revoke all on function public.review_listing(uuid, boolean, text), public.decide_store(uuid, boolean, text),
  public.save_store_plan(uuid, text, text, int, smallint, int, text, text, boolean), public.set_store_plan(uuid, uuid), public.set_category_commission(text, smallint),
  public.save_signup_question(uuid, text, text, text, text[], boolean, boolean), public.answer_signup_questions(uuid, jsonb), public.suspend_user(uuid, boolean, text),
  public.open_support_view(uuid, text), public.report_sales(int), public.report_products(int), public.report_stores(int), public.report_users(int), public.report_inventory()
  from public, anon;
grant execute on function public.review_listing(uuid, boolean, text), public.decide_store(uuid, boolean, text),
  public.save_store_plan(uuid, text, text, int, smallint, int, text, text, boolean), public.set_store_plan(uuid, uuid), public.set_category_commission(text, smallint),
  public.save_signup_question(uuid, text, text, text, text[], boolean, boolean), public.answer_signup_questions(uuid, jsonb), public.suspend_user(uuid, boolean, text),
  public.open_support_view(uuid, text), public.report_sales(int), public.report_products(int), public.report_stores(int), public.report_users(int), public.report_inventory()
  to authenticated;

-- Staff search for people by name or email (support, compliance, admin).
create or replace function public.admin_find_users(p_q text)
returns table (profile_id uuid, display_name text, email text, joined date, suspended boolean, suspended_reason text, stores int, orders int)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not app.has_staff_role('{support,compliance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  return query
  select pr.id, pr.display_name, u.email::text, pr.created_at::date, pr.suspended_at is not null, pr.suspended_reason,
         (select count(*) from organization_members m where m.profile_id = pr.id)::int,
         (select count(*) from orders o where o.customer_profile_id = pr.id and o.status in ('confirmed', 'completed'))::int
  from profiles pr join auth.users u on u.id = pr.id
  where length(trim(coalesce(p_q, ''))) = 0 or pr.display_name ilike '%' || trim(p_q) || '%' or u.email ilike '%' || trim(p_q) || '%'
  order by pr.created_at desc limit 100;
end $$;
revoke all on function public.admin_find_users(text) from public, anon;
grant execute on function public.admin_find_users(text) to authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 71 $$;
