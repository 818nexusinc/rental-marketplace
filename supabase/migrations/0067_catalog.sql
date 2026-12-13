-- 0067_catalog.sql
-- Catalog tools (2026-12-13 feature build): SKUs and barcodes with scan lookup, low-stock alerts,
-- file attachments on listings (manuals, size charts), a shared catalog stores can list from,
-- requests to add products to it, and per-category filters for search.

-- Codes and stock alerts ------------------------------------------------------------------------
alter table public.products
  add column sku text check (sku is null or sku ~ '^[A-Za-z0-9._/-]{1,40}$'),
  add column barcode text check (barcode is null or barcode ~ '^[A-Za-z0-9-]{4,48}$'),
  add column low_stock_threshold smallint check (low_stock_threshold is null or low_stock_threshold between 0 and 1000),
  add column catalog_product_id uuid;
create unique index products_org_sku on public.products (organization_id, lower(sku)) where sku is not null;
create index products_org_barcode on public.products (organization_id, barcode) where barcode is not null;

create or replace function public.set_listing_codes(p_product uuid, p_sku text, p_barcode text, p_low_stock smallint)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organization_id into v_org from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update products set sku = nullif(trim(p_sku), ''), barcode = nullif(regexp_replace(coalesce(p_barcode, ''), '\s', '', 'g'), ''),
    low_stock_threshold = p_low_stock where id = p_product;
end $$;

-- A scanned or typed code (SKU, barcode, or a listing's share code from its QR label) to a listing of this store.
create or replace function public.find_listing_by_code(p_org uuid, p_code text)
returns table (product_id uuid, title text, share_code text, status text)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, p.share_code, p.status::text from products p
  where app.is_org_member(p_org) and p.organization_id = p_org
    and (lower(p.sku) = lower(trim(p_code)) or p.barcode = regexp_replace(p_code, '\s', '', 'g') or p.share_code = trim(p_code)
         or trim(p_code) like '%/l/' || p.share_code)
  limit 5
$$;

-- Sale listings at or below their alert level (units on hand minus units held or sold-not-picked-up).
create or replace function public.low_stock_listings(p_org uuid)
returns table (product_id uuid, title text, available int, threshold smallint)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, public.listing_sale_stock(p.share_code), p.low_stock_threshold
  from products p
  where app.is_org_member(p_org) and p.organization_id = p_org and p.status = 'published' and p.low_stock_threshold is not null
    and public.listing_sale_stock(p.share_code) <= p.low_stock_threshold
  order by 3
$$;
revoke all on function public.set_listing_codes(uuid, text, text, smallint), public.find_listing_by_code(uuid, text), public.low_stock_listings(uuid) from public, anon;
grant execute on function public.set_listing_codes(uuid, text, text, smallint), public.find_listing_by_code(uuid, text), public.low_stock_listings(uuid) to authenticated;

-- Attachments -----------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-files', 'listing-files', true, 5242880, '{application/pdf,image/webp,image/jpeg,image/png}')
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists listing_files_member_insert on storage.objects;
drop policy if exists listing_files_member_delete on storage.objects;
create policy listing_files_member_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-files' and app.is_org_member(app.storage_org(name), '{owner,manager}'));
create policy listing_files_member_delete on storage.objects for delete to authenticated
  using (bucket_id = 'listing-files' and app.is_org_member(app.storage_org(name), '{owner,manager}'));

create table public.product_attachments (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  title text not null check (length(title) between 2 and 80),
  path text not null,
  bytes int not null check (bytes between 1 and 5242880),
  created_at timestamptz not null default now()
);
alter table public.product_attachments enable row level security;
create policy attachments_members on public.product_attachments for select
  using (exists (select 1 from products p where p.id = product_id and app.is_org_member(p.organization_id)));
revoke insert, update, delete on public.product_attachments from anon, authenticated;
create trigger product_attachments_contact before insert or update on public.product_attachments
  for each row execute function app.guard_contact_text('public', 'title');

-- Server records an uploaded file (after checking its type and size).
create or replace function public.add_listing_attachment(p_product uuid, p_title text, p_path text, p_bytes int)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid; v uuid;
begin
  select organization_id into v_org from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if app.storage_org(p_path) is distinct from v_org then raise exception 'invalid_path'; end if;
  if (select count(*) from product_attachments where product_id = p_product) >= 5 then raise exception 'too_many_files'; end if;
  insert into product_attachments (product_id, title, path, bytes) values (p_product, trim(p_title), p_path, p_bytes) returning id into v;
  return v;
end $$;

create or replace function public.remove_listing_attachment(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_path text;
begin
  delete from product_attachments a using products p
  where a.id = p_id and p.id = a.product_id and app.is_org_member(p.organization_id, '{owner,manager}')
  returning a.path into v_path;
  return v_path;
end $$;
revoke all on function public.add_listing_attachment(uuid, text, text, int), public.remove_listing_attachment(uuid) from public, anon;
grant execute on function public.add_listing_attachment(uuid, text, text, int), public.remove_listing_attachment(uuid) to authenticated;

create or replace function public.listing_attachments(p_share_code text)
returns table (id uuid, title text, path text, bytes int)
language sql stable security definer set search_path = public as $$
  select a.id, a.title, a.path, a.bytes from product_attachments a join products p on p.id = a.product_id
  where p.share_code = p_share_code and p.status = 'published' order by a.created_at
$$;
grant execute on function public.listing_attachments(text) to anon, authenticated, service_role;

-- Shared catalog --------------------------------------------------------------------------------
create table public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id),
  title text not null check (length(title) between 3 and 120),
  brand text check (length(brand) <= 60),
  model text check (length(model) <= 60),
  description text not null default '' check (length(description) <= 4000),
  attributes jsonb not null default '{}',
  suggested_daily_cents int check (suggested_daily_cents >= 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
alter table public.catalog_products enable row level security;
create policy catalog_read on public.catalog_products for select using (is_active or app.has_staff_role('{admin,super_admin,compliance}'));
revoke insert, update, delete on public.catalog_products from anon, authenticated;
alter table public.products add constraint products_catalog_fk foreign key (catalog_product_id) references public.catalog_products (id);

create table public.catalog_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  requested_by uuid not null references public.profiles (id),
  title text not null check (length(title) between 3 and 120),
  brand text check (length(brand) <= 60),
  model text check (length(model) <= 60),
  note text check (length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'added', 'declined')),
  catalog_product_id uuid references public.catalog_products (id),
  staff_note text check (length(staff_note) <= 500),
  created_at timestamptz not null default now()
);
alter table public.catalog_requests enable row level security;
create policy catalog_requests_read on public.catalog_requests for select
  using (app.is_org_member(organization_id) or app.has_staff_role('{admin,super_admin,compliance}'));
revoke insert, update, delete on public.catalog_requests from anon, authenticated;
create trigger catalog_requests_contact before insert or update on public.catalog_requests
  for each row execute function app.guard_contact_text('public', 'title', 'note');

create or replace function public.request_catalog_product(p_org uuid, p_title text, p_brand text, p_model text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if (select count(*) from catalog_requests where organization_id = p_org and status = 'open') >= 20 then raise exception 'too_many_requests'; end if;
  insert into catalog_requests (organization_id, requested_by, title, brand, model, note)
  values (p_org, auth.uid(), trim(p_title), nullif(trim(p_brand), ''), nullif(trim(p_model), ''), nullif(trim(p_note), ''))
  returning id into v;
  return v;
end $$;

create or replace function public.save_catalog_product(p_id uuid, p_category text, p_title text, p_brand text, p_model text, p_description text,
  p_suggested_daily_cents int, p_active boolean, p_request uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; v_cat uuid;
begin
  if not app.has_staff_role('{admin,super_admin,compliance}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  select id into v_cat from categories where slug = p_category;
  if v_cat is null then raise exception 'invalid_category'; end if;
  if p_id is null then
    insert into catalog_products (category_id, title, brand, model, description, suggested_daily_cents, is_active, created_by)
    values (v_cat, trim(p_title), nullif(trim(p_brand), ''), nullif(trim(p_model), ''), coalesce(p_description, ''), p_suggested_daily_cents, p_active, auth.uid())
    returning id into v;
  else
    update catalog_products set category_id = v_cat, title = trim(p_title), brand = nullif(trim(p_brand), ''), model = nullif(trim(p_model), ''),
      description = coalesce(p_description, ''), suggested_daily_cents = p_suggested_daily_cents, is_active = p_active
    where id = p_id returning id into v;
  end if;
  if p_request is not null then update catalog_requests set status = 'added', catalog_product_id = v where id = p_request and status = 'open'; end if;
  return v;
end $$;

create or replace function public.decline_catalog_request(p_request uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin,compliance}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  update catalog_requests set status = 'declined', staff_note = nullif(trim(p_note), '') where id = p_request and status = 'open';
end $$;
revoke all on function public.request_catalog_product(uuid, text, text, text, text), public.save_catalog_product(uuid, text, text, text, text, text, int, boolean, uuid),
  public.decline_catalog_request(uuid, text) from public, anon;
grant execute on function public.request_catalog_product(uuid, text, text, text, text), public.save_catalog_product(uuid, text, text, text, text, text, int, boolean, uuid),
  public.decline_catalog_request(uuid, text) to authenticated;

-- Category filters ------------------------------------------------------------------------------
-- Staff define filters per category; a listing's values live in products.attributes ({key: value}).
create table public.category_filters (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  label_en text not null check (length(label_en) between 2 and 40),
  label_fr text not null check (length(label_fr) between 2 and 40),
  options text[] not null check (array_length(options, 1) between 2 and 20),
  sort smallint not null default 0,
  unique (category_id, key)
);
alter table public.category_filters enable row level security;
create policy category_filters_read on public.category_filters for select using (true);
revoke insert, update, delete on public.category_filters from anon, authenticated;
grant select on public.category_filters to anon, authenticated;

create or replace function public.save_category_filter(p_category text, p_key text, p_label_en text, p_label_fr text, p_options text[], p_delete boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_cat uuid;
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  select id into v_cat from categories where slug = p_category;
  if v_cat is null then raise exception 'invalid_category'; end if;
  if p_delete then delete from category_filters where category_id = v_cat and key = p_key; return; end if;
  insert into category_filters (category_id, key, label_en, label_fr, options)
  values (v_cat, p_key, trim(p_label_en), trim(p_label_fr), (select array_agg(trim(o)) from unnest(p_options) o where length(trim(o)) > 0))
  on conflict (category_id, key) do update set label_en = excluded.label_en, label_fr = excluded.label_fr, options = excluded.options;
end $$;

-- Store sets a listing's filter values; only known keys and options are kept.
create or replace function public.set_listing_attributes(p_product uuid, p_values jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_cat uuid; v_clean jsonb := '{}';
begin
  select organization_id, category_id into v_org, v_cat from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_authorized' using errcode = '42501'; end if;
  select coalesce(jsonb_object_agg(f.key, p_values ->> f.key), '{}') into v_clean
  from category_filters f where f.category_id = v_cat and (p_values ->> f.key) = any (f.options);
  update products set attributes = (coalesce(attributes, '{}') - (select coalesce(array_agg(key), '{}') from category_filters where category_id = v_cat)) || v_clean
  where id = p_product;
end $$;
revoke all on function public.save_category_filter(text, text, text, text, text[], boolean), public.set_listing_attributes(uuid, jsonb) from public, anon;
grant execute on function public.save_category_filter(text, text, text, text, text[], boolean), public.set_listing_attributes(uuid, jsonb) to authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 67 $$;
