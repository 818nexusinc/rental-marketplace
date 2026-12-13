-- 0065_addons_agreements_checklists.sql
-- Rental add-ons, store rental agreements signed at checkout, and custom pick-up/return
-- checklists (2026-12-13 feature build).
--
-- Agreements are the STORE's own terms, written by the store. The platform never marks them
-- legally approved; the app tells stores to have them reviewed by a lawyer. Signatures keep the
-- exact text signed (hash + version) and are append-only.

-- Add-ons ---------------------------------------------------------------------------------------
create table public.product_addons (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (length(name) between 2 and 60),
  price_cents int not null check (price_cents between 0 and 1000000),
  per_day boolean not null default false,
  max_quantity smallint not null default 1 check (max_quantity between 1 and 10),
  is_active boolean not null default true,
  sort smallint not null default 0,
  created_at timestamptz not null default now()
);
create index product_addons_product on public.product_addons (product_id) where is_active;
alter table public.product_addons enable row level security;
create policy addons_members on public.product_addons for select
  using (exists (select 1 from products p where p.id = product_id and app.is_org_member(p.organization_id)));
revoke insert, update, delete on public.product_addons from anon, authenticated;
create trigger product_addons_contact before insert or update on public.product_addons
  for each row execute function app.guard_contact_text('public', 'name');

-- Public: the active add-ons of a published listing.
create or replace function public.listing_addons(p_share_code text)
returns table (id uuid, name text, price_cents int, per_day boolean, max_quantity smallint)
language sql stable security definer set search_path = public as $$
  select a.id, a.name, a.price_cents, a.per_day, a.max_quantity
  from product_addons a join products p on p.id = a.product_id
  where p.share_code = p_share_code and p.status = 'published' and a.is_active
  order by a.sort, a.created_at
$$;
grant execute on function public.listing_addons(text) to anon, authenticated, service_role;

-- Replaces a listing's add-ons with the given list (max 10): [{name, price_cents, per_day, max_quantity}].
create or replace function public.save_listing_addons(p_product uuid, p_addons jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid; e jsonb; i int := 0;
begin
  select organization_id into v_org from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if jsonb_typeof(p_addons) <> 'array' or jsonb_array_length(p_addons) > 10 then raise exception 'invalid_addons'; end if;
  update product_addons set is_active = false where product_id = p_product;
  for e in select * from jsonb_array_elements(p_addons) loop
    insert into product_addons (product_id, name, price_cents, per_day, max_quantity, sort)
    values (p_product, trim(e ->> 'name'), (e ->> 'price_cents')::int, coalesce((e ->> 'per_day')::boolean, false),
            coalesce((e ->> 'max_quantity')::smallint, 1), i);
    i := i + 1;
  end loop;
end $$;
revoke all on function public.save_listing_addons(uuid, jsonb) from public, anon;
grant execute on function public.save_listing_addons(uuid, jsonb) to authenticated;

-- Agreements ------------------------------------------------------------------------------------
create table public.store_agreements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  version int not null,
  title text not null check (length(title) between 3 and 120),
  body text not null check (length(body) between 50 and 20000),
  body_sha256 text not null,
  is_current boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (organization_id, version)
);
create unique index store_agreements_one_current on public.store_agreements (organization_id) where is_current;
alter table public.store_agreements enable row level security;
create policy agreements_members on public.store_agreements for select using (app.is_org_member(organization_id));
revoke insert, update, delete on public.store_agreements from anon, authenticated;
create trigger store_agreements_contact before insert or update on public.store_agreements
  for each row execute function app.guard_contact_text('public', 'title', 'body');

create table public.agreement_signatures (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  agreement_id uuid not null references public.store_agreements (id),
  signed_by uuid not null references public.profiles (id),
  signed_name text not null check (length(signed_name) between 2 and 120),
  body_sha256 text not null,
  signed_at timestamptz not null default now(),
  unique (order_id, agreement_id)
);
alter table public.agreement_signatures enable row level security;
create policy signatures_parties on public.agreement_signatures for select using (
  signed_by = auth.uid()
  or exists (select 1 from store_agreements a where a.id = agreement_id and app.is_org_member(a.organization_id))
  or app.has_staff_role('{support,compliance,admin,super_admin}'));
revoke insert, update, delete on public.agreement_signatures from anon, authenticated;
create trigger agreement_signatures_append_only before update or delete on public.agreement_signatures
  for each row execute function app.forbid_mutation();

-- Store publishes a new version (the previous one stays for orders that signed it).
create or replace function public.publish_store_agreement(p_org uuid, p_title text, p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not app.is_org_member(p_org, '{owner}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  select coalesce(max(version), 0) + 1 into v from store_agreements where organization_id = p_org;
  update store_agreements set is_current = false where organization_id = p_org and is_current;
  insert into store_agreements (organization_id, version, title, body, body_sha256, created_by)
  values (p_org, v, trim(p_title), trim(p_body), encode(sha256(convert_to(trim(p_body), 'UTF8')), 'hex'), auth.uid());
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'store_agreement', v::text, 'agreement_published', jsonb_build_object('version', v));
  return v;
end $$;

create or replace function public.withdraw_store_agreement(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update store_agreements set is_current = false where organization_id = p_org and is_current;
end $$;
revoke all on function public.publish_store_agreement(uuid, text, text), public.withdraw_store_agreement(uuid) from public, anon;
grant execute on function public.publish_store_agreement(uuid, text, text), public.withdraw_store_agreement(uuid) to authenticated;

-- Public: the store's current rental agreement for a listing (shown before booking).
create or replace function public.listing_agreement(p_share_code text)
returns table (id uuid, organization_id uuid, store_name text, version int, title text, body text, body_sha256 text)
language sql stable security definer set search_path = public as $$
  select a.id, a.organization_id, o.display_name, a.version, a.title, a.body, a.body_sha256
  from products p join organizations o on o.id = p.organization_id
  join store_agreements a on a.organization_id = p.organization_id and a.is_current
  where p.share_code = p_share_code and p.status = 'published'
$$;
grant execute on function public.listing_agreement(text) to anon, authenticated, service_role;

-- Server records the signature with the order (the customer typed their name and ticked the box).
create or replace function public.record_agreement_signature(p_order uuid, p_agreement uuid, p_customer uuid, p_name text, p_sha text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from orders where id = p_order and customer_profile_id = p_customer) then raise exception 'order_not_found'; end if;
  if not exists (select 1 from store_agreements where id = p_agreement and body_sha256 = p_sha) then raise exception 'agreement_changed'; end if;
  insert into agreement_signatures (order_id, agreement_id, signed_by, signed_name, body_sha256)
  values (p_order, p_agreement, p_customer, trim(p_name), p_sha)
  on conflict (order_id, agreement_id) do nothing;
end $$;
revoke all on function public.record_agreement_signature(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.record_agreement_signature(uuid, uuid, uuid, text, text) to service_role;

-- Checklists ------------------------------------------------------------------------------------
create table public.store_checklists (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  stage text not null check (stage in ('pickup', 'return')),
  items text[] not null default '{}' check (array_length(items, 1) is null or array_length(items, 1) <= 20),
  updated_at timestamptz not null default now(),
  primary key (organization_id, stage)
);
alter table public.store_checklists enable row level security;
create policy checklists_members on public.store_checklists for select using (app.is_org_member(organization_id));
revoke insert, update, delete on public.store_checklists from anon, authenticated;

create or replace function public.save_store_checklist(p_org uuid, p_stage text, p_items text[])
returns void language plpgsql security definer set search_path = public as $$
declare v text[];
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  select coalesce(array_agg(left(trim(x), 80)), '{}') into v from unnest(p_items) x where length(trim(x)) > 1;
  insert into store_checklists (organization_id, stage, items, updated_at) values (p_org, p_stage, v, now())
  on conflict (organization_id, stage) do update set items = excluded.items, updated_at = now();
end $$;
revoke all on function public.save_store_checklist(uuid, text, text[]) from public, anon;
grant execute on function public.save_store_checklist(uuid, text, text[]) to authenticated;

