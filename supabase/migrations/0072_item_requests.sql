-- 0072_item_requests.sql
-- "Looking for" requests: anyone signed in can ask for an item they want to rent, buy or get for
-- free. People who have it answer with a listing (an existing one, or one they post from the
-- request). Requests show only a first name and initial, a town and the first three characters
-- of the postal code. Answers are listings, so any deal still happens in the app.

create table public.item_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (length(trim(title)) between 3 and 80),
  details text not null default '' check (length(details) <= 1000),
  category_id uuid references public.categories (id),
  wants text[] not null check (cardinality(wants) between 1 and 3 and wants <@ '{rent,buy,free}'),
  budget_cents int check (budget_cents between 0 and 10000000),
  needed_from date,
  needed_to date,
  city text not null check (length(trim(city)) between 2 and 60),
  postal_prefix text not null check (postal_prefix ~ '^E[0-9][A-Z]$'),
  status text not null default 'open' check (status in ('open', 'found', 'closed', 'removed')),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (needed_to is null or needed_from is null or needed_to >= needed_from)
);
create index item_requests_open_idx on public.item_requests (status, expires_at desc);
create index item_requests_profile_idx on public.item_requests (profile_id);

create table public.request_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.item_requests (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  offered_by uuid not null references public.profiles (id),
  note text not null default '' check (length(note) <= 300),
  status text not null default 'offered' check (status in ('offered', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  unique (request_id, product_id)
);
create index request_offers_request_idx on public.request_offers (request_id);

alter table public.item_requests enable row level security;
alter table public.request_offers enable row level security;
-- Owners read their own rows directly; everyone else goes through the functions below, which
-- leave out who asked.
create policy item_requests_own on public.item_requests for select using (profile_id = auth.uid() or app.has_staff_role('{support,compliance,admin,super_admin}'));
create policy request_offers_parties on public.request_offers for select using (
  offered_by = auth.uid() or app.is_org_member(organization_id)
  or exists (select 1 from item_requests r where r.id = request_id and r.profile_id = auth.uid())
  or app.has_staff_role('{support,compliance,admin,super_admin}'));
revoke all on public.item_requests, public.request_offers from anon;
revoke insert, update, delete on public.item_requests, public.request_offers from authenticated;
grant select on public.item_requests, public.request_offers to authenticated;

create trigger item_requests_contact before insert or update on public.item_requests
  for each row execute function app.guard_contact_text('public', 'title', 'details', 'city');
create trigger request_offers_contact before insert or update on public.request_offers
  for each row execute function app.guard_contact_text('strict', 'note');

alter table public.blocked_text_attempts drop constraint if exists blocked_text_attempts_context_check;
alter table public.blocked_text_attempts add constraint blocked_text_attempts_context_check
  check (context in ('message', 'quote', 'return', 'review', 'rating', 'inspection', 'automation', 'listing', 'store', 'profile', 'request'));

create or replace function app.request_is_open(r public.item_requests) returns boolean language sql stable as $$
  select r.status = 'open' and r.expires_at > now()
$$;

-- Posting --------------------------------------------------------------------------------------
create or replace function public.save_item_request(
  p_id uuid, p_title text, p_details text, p_category text, p_wants text[], p_budget_cents int,
  p_from date, p_to date, p_city text, p_postal_code text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_pc text := upper(regexp_replace(coalesce(p_postal_code, ''), '\s', '', 'g')); v_cat uuid; v_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if exists (select 1 from profiles where id = v_user and suspended_at is not null) then raise exception 'account_suspended'; end if;
  if v_pc !~ '^[A-Z][0-9][A-Z][0-9][A-Z][0-9]$' then raise exception 'postal_code_invalid'; end if;
  if left(v_pc, 1) <> 'E' then raise exception 'region_not_open'; end if;
  if p_category is not null and p_category <> '' then
    select id into v_cat from categories where slug = p_category;
    if v_cat is null then raise exception 'category_invalid'; end if;
  end if;
  if p_from is not null and p_from < current_date then raise exception 'dates_invalid'; end if;
  if p_id is null then
    if (select count(*) from item_requests where profile_id = v_user and status = 'open' and expires_at > now()) >= 5 then raise exception 'too_many_requests'; end if;
    if (select count(*) from item_requests where profile_id = v_user and created_at > now() - interval '1 day') >= 10 then raise exception 'too_many_requests'; end if;
    insert into item_requests (profile_id, title, details, category_id, wants, budget_cents, needed_from, needed_to, city, postal_prefix)
    values (v_user, trim(p_title), trim(coalesce(p_details, '')), v_cat, p_wants, p_budget_cents, p_from, p_to, trim(p_city), left(v_pc, 3))
    returning id into v_id;
  else
    update item_requests set title = trim(p_title), details = trim(coalesce(p_details, '')), category_id = v_cat, wants = p_wants, budget_cents = p_budget_cents,
      needed_from = p_from, needed_to = p_to, city = trim(p_city), postal_prefix = left(v_pc, 3), updated_at = now()
    where id = p_id and profile_id = v_user and status = 'open' returning id into v_id;
    if v_id is null then raise exception 'request_not_found'; end if;
  end if;
  return v_id;
end $$;

-- found / closed by the person who asked; 'renew' gives an open request another 30 days.
create or replace function public.set_item_request_status(p_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action = 'renew' then
    update item_requests set expires_at = now() + interval '30 days', status = 'open', updated_at = now()
    where id = p_id and profile_id = auth.uid() and status in ('open', 'closed');
  elsif p_action in ('found', 'closed') then
    update item_requests set status = p_action, updated_at = now() where id = p_id and profile_id = auth.uid() and status = 'open';
  else
    raise exception 'invalid_action';
  end if;
  if not found then raise exception 'request_not_found'; end if;
end $$;

-- Staff take down a request that breaks the rules.
create or replace function public.remove_item_request(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{support,compliance,admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update item_requests set status = 'removed', updated_at = now() where id = p_id;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'staff', 'item_request', p_id::text, 'item_request_removed', jsonb_build_object('reason', p_reason));
end $$;

-- Reading --------------------------------------------------------------------------------------
create or replace function public.open_item_requests(p_q text, p_category text, p_want text, p_city text, p_limit int default 60)
returns table (id uuid, title text, details text, category_slug text, category_en text, category_fr text, wants text[], budget_cents int,
  needed_from date, needed_to date, city text, postal_prefix text, asker text, offers int, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.title, r.details, c.slug, c.name_en, c.name_fr, r.wants, r.budget_cents, r.needed_from, r.needed_to, r.city, r.postal_prefix,
         app.short_name(p.display_name), (select count(*) from request_offers o where o.request_id = r.id and o.status = 'offered')::int, r.created_at, r.expires_at
  from item_requests r join profiles p on p.id = r.profile_id left join categories c on c.id = r.category_id
  where r.status = 'open' and r.expires_at > now()
    and (coalesce(p_q, '') = '' or r.title ilike '%' || p_q || '%' or r.details ilike '%' || p_q || '%')
    and (coalesce(p_category, '') = '' or c.slug = p_category)
    and (coalesce(p_want, '') = '' or p_want = any (r.wants))
    and (coalesce(p_city, '') = '' or r.city ilike p_city)
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 60), 1), 200)
$$;

create or replace function public.item_request(p_id uuid)
returns table (id uuid, title text, details text, category_slug text, category_en text, category_fr text, wants text[], budget_cents int,
  needed_from date, needed_to date, city text, postal_prefix text, asker text, offers int, status text, created_at timestamptz, expires_at timestamptz, is_mine boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.title, r.details, c.slug, c.name_en, c.name_fr, r.wants, r.budget_cents, r.needed_from, r.needed_to, r.city, r.postal_prefix,
         app.short_name(p.display_name), (select count(*) from request_offers o where o.request_id = r.id and o.status = 'offered')::int,
         case when r.expires_at <= now() and r.status = 'open' then 'expired' else r.status end, r.created_at, r.expires_at, r.profile_id = auth.uid()
  from item_requests r join profiles p on p.id = r.profile_id left join categories c on c.id = r.category_id
  where r.id = p_id and (r.status in ('open', 'found') or r.profile_id = auth.uid())
$$;

-- Answers ----------------------------------------------------------------------------------------
create or replace function public.offer_listing_for_request(p_request uuid, p_product uuid, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); r item_requests; v_org uuid; v_status listing_status; v_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if exists (select 1 from profiles where id = v_user and suspended_at is not null) then raise exception 'account_suspended'; end if;
  select * into r from item_requests where id = p_request;
  if r.id is null or not app.request_is_open(r) then raise exception 'request_closed'; end if;
  select organization_id, status into v_org, v_status from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if v_status not in ('published', 'pending_review') then raise exception 'listing_not_live'; end if;
  if r.profile_id = v_user then raise exception 'own_request'; end if;
  if exists (select 1 from organization_members m where m.organization_id = v_org and m.profile_id = r.profile_id) then raise exception 'own_request'; end if;
  if (select count(*) from request_offers where offered_by = v_user and created_at > now() - interval '1 day') >= 30 then raise exception 'too_many_offers'; end if;
  insert into request_offers (request_id, product_id, organization_id, offered_by, note)
  values (p_request, p_product, v_org, v_user, trim(coalesce(p_note, '')))
  on conflict (request_id, product_id) do update set note = excluded.note, status = 'offered'
    where request_offers.status <> 'declined'
  returning id into v_id;
  if v_id is null then raise exception 'offer_declined'; end if;
  return v_id;
end $$;

-- The asker declines an answer; the store withdraws its own.
create or replace function public.set_request_offer_status(p_offer uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status = 'declined' then
    update request_offers o set status = 'declined' from item_requests r
    where o.id = p_offer and r.id = o.request_id and r.profile_id = auth.uid() and o.status = 'offered';
  elsif p_status = 'withdrawn' then
    update request_offers set status = 'withdrawn' where id = p_offer and app.is_org_member(organization_id, '{owner,manager}') and status = 'offered';
  else
    raise exception 'invalid_status';
  end if;
  if not found then raise exception 'offer_not_found'; end if;
end $$;

-- Answers on a request: the asker sees all live ones; anyone else sees only the share codes of
-- public listings (the listing pages are public anyway).
create or replace function public.request_offer_listings(p_request uuid)
returns table (offer_id uuid, share_code text, note text, status text, created_at timestamptz, is_mine boolean)
language sql stable security definer set search_path = public as $$
  select o.id, p.share_code, case when r.profile_id = auth.uid() or o.offered_by = auth.uid() then o.note else '' end,
         o.status, o.created_at, app.is_org_member(o.organization_id)
  from request_offers o join item_requests r on r.id = o.request_id join products p on p.id = o.product_id
  where o.request_id = p_request and p.status = 'published'
    and (o.status = 'offered' or r.profile_id = auth.uid() or o.offered_by = auth.uid())
    and (r.status in ('open', 'found') or r.profile_id = auth.uid())
  order by o.created_at desc
$$;

-- For notification email (server only): who asked, and what.
create or replace function public.request_offer_facts(p_offer uuid)
returns table (request_id uuid, request_title text, asker uuid, listing_title text, share_code text, store text)
language sql stable security definer set search_path = public as $$
  select r.id, r.title, r.profile_id, p.title, p.share_code, org.display_name
  from request_offers o join item_requests r on r.id = o.request_id join products p on p.id = o.product_id join organizations org on org.id = o.organization_id
  where o.id = p_offer
$$;

-- Open requests a store could answer: in the categories it lists in, newest first.
create or replace function public.requests_for_store(p_org uuid, p_limit int default 10)
returns table (id uuid, title text, city text, wants text[], budget_cents int, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.title, r.city, r.wants, r.budget_cents, r.created_at
  from item_requests r
  where app.is_org_member(p_org) and r.status = 'open' and r.expires_at > now()
    and r.profile_id <> auth.uid()
    and (r.category_id is null or r.category_id in (select distinct category_id from products where organization_id = p_org and status in ('published', 'paused')))
    and not exists (select 1 from request_offers o where o.request_id = r.id and o.organization_id = p_org)
  order by r.created_at desc limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;

revoke all on function public.save_item_request(uuid, text, text, text, text[], int, date, date, text, text), public.set_item_request_status(uuid, text),
  public.remove_item_request(uuid, text), public.offer_listing_for_request(uuid, uuid, text), public.set_request_offer_status(uuid, text),
  public.requests_for_store(uuid, int), public.request_offer_facts(uuid) from public, anon;
grant execute on function public.save_item_request(uuid, text, text, text, text[], int, date, date, text, text), public.set_item_request_status(uuid, text),
  public.remove_item_request(uuid, text), public.offer_listing_for_request(uuid, uuid, text), public.set_request_offer_status(uuid, text),
  public.requests_for_store(uuid, int) to authenticated;
revoke all on function public.request_offer_facts(uuid) from authenticated;
grant execute on function public.request_offer_facts(uuid) to service_role;
grant execute on function public.open_item_requests(text, text, text, text, int), public.item_request(uuid), public.request_offer_listings(uuid) to anon, authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 72 $$;
