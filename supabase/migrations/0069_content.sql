-- 0069_content.sql
-- Content managed by staff (2026-12-13 feature build): information pages and blog posts, FAQs
-- (site-wide or per category), product collections, homepage banners, a seasonal theme, header
-- and footer links, social handles and default search-engine text. Published content is public;
-- only admins change it, through these functions.

create table public.site_pages (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('page', 'post')),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title_en text not null check (length(title_en) between 2 and 120),
  title_fr text not null check (length(title_fr) between 2 and 120),
  body_en text not null default '' check (length(body_en) <= 50000),
  body_fr text not null default '' check (length(body_fr) <= 50000),
  meta_description_en text check (length(meta_description_en) <= 160),
  meta_description_fr text check (length(meta_description_fr) <= 160),
  is_published boolean not null default false,
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories (id) on delete cascade,
  question_en text not null check (length(question_en) between 5 and 200),
  question_fr text not null check (length(question_fr) between 5 and 200),
  answer_en text not null check (length(answer_en) between 2 and 4000),
  answer_fr text not null check (length(answer_fr) between 2 and 4000),
  sort smallint not null default 0,
  is_published boolean not null default true
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  title_en text not null check (length(title_en) between 2 and 80),
  title_fr text not null check (length(title_fr) between 2 and 80),
  description_en text check (length(description_en) <= 300),
  description_fr text check (length(description_fr) <= 300),
  -- manual: the listed share codes; category: newest in a category; newest: newest overall;
  -- popular: most booked in the last 90 days; deals: listings with longer-rental or bulk discounts.
  rule text not null check (rule in ('manual', 'category', 'newest', 'popular', 'deals')),
  share_codes text[] not null default '{}' check (array_length(share_codes, 1) is null or array_length(share_codes, 1) <= 48),
  category_slug text references public.categories (slug),
  show_on_home boolean not null default false,
  sort smallint not null default 0,
  is_published boolean not null default true
);

create table public.site_settings (
  key text primary key check (key in ('banners', 'theme', 'nav_header', 'nav_footer', 'social', 'seo')),
  value jsonb not null,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.site_settings (key, value) values
  ('banners', '[]'), ('theme', '"none"'), ('nav_header', '[]'), ('nav_footer', '[]'), ('social', '{}'),
  ('seo', '{"title_en": "Rent, buy or get it free from people near you", "title_fr": "Louez, achetez ou obtenez gratuitement près de chez vous", "description_en": "Rent, buy or give away with checked members and local stores across New Brunswick.", "description_fr": "Louez, achetez ou donnez avec des membres vérifiés et des boutiques locales au Nouveau-Brunswick."}');

alter table public.site_pages enable row level security;
alter table public.faqs enable row level security;
alter table public.collections enable row level security;
alter table public.site_settings enable row level security;
create policy site_pages_read on public.site_pages for select using (is_published or app.has_staff_role('{admin,super_admin}'));
create policy faqs_read on public.faqs for select using (is_published or app.has_staff_role('{admin,super_admin}'));
create policy collections_read on public.collections for select using (is_published or app.has_staff_role('{admin,super_admin}'));
create policy site_settings_read on public.site_settings for select using (true);
revoke insert, update, delete on public.site_pages, public.faqs, public.collections, public.site_settings from anon, authenticated;
grant select on public.site_pages, public.faqs, public.collections, public.site_settings to anon, authenticated;

create or replace function app.require_content_admin() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not app.has_staff_role('{admin,super_admin}') then raise exception 'not_authorized' using errcode = '42501'; end if;
end $$;

create or replace function public.save_site_page(p_id uuid, p_kind text, p_slug text, p_title_en text, p_title_fr text, p_body_en text, p_body_fr text,
  p_meta_en text, p_meta_fr text, p_published boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform app.require_content_admin();
  if p_id is null then
    insert into site_pages (kind, slug, title_en, title_fr, body_en, body_fr, meta_description_en, meta_description_fr, is_published, published_at)
    values (p_kind, p_slug, p_title_en, p_title_fr, coalesce(p_body_en, ''), coalesce(p_body_fr, ''), nullif(p_meta_en, ''), nullif(p_meta_fr, ''), p_published,
            case when p_published then now() end) returning id into v;
  else
    update site_pages set kind = p_kind, slug = p_slug, title_en = p_title_en, title_fr = p_title_fr, body_en = coalesce(p_body_en, ''), body_fr = coalesce(p_body_fr, ''),
      meta_description_en = nullif(p_meta_en, ''), meta_description_fr = nullif(p_meta_fr, ''), is_published = p_published,
      published_at = case when p_published then coalesce(published_at, now()) end, updated_at = now()
    where id = p_id returning id into v;
  end if;
  return v;
end $$;

create or replace function public.save_faq(p_id uuid, p_category text, p_q_en text, p_q_fr text, p_a_en text, p_a_fr text, p_sort smallint, p_published boolean, p_delete boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform app.require_content_admin();
  if p_delete then delete from faqs where id = p_id; return; end if;
  if p_id is null then
    insert into faqs (category_id, question_en, question_fr, answer_en, answer_fr, sort, is_published)
    values ((select id from categories where slug = nullif(p_category, '')), p_q_en, p_q_fr, p_a_en, p_a_fr, coalesce(p_sort, 0), p_published);
  else
    update faqs set category_id = (select id from categories where slug = nullif(p_category, '')), question_en = p_q_en, question_fr = p_q_fr,
      answer_en = p_a_en, answer_fr = p_a_fr, sort = coalesce(p_sort, 0), is_published = p_published where id = p_id;
  end if;
end $$;

create or replace function public.save_collection(p_id uuid, p_slug text, p_title_en text, p_title_fr text, p_desc_en text, p_desc_fr text, p_rule text,
  p_codes text[], p_category text, p_home boolean, p_sort smallint, p_published boolean, p_delete boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform app.require_content_admin();
  if p_delete then delete from collections where id = p_id; return; end if;
  if p_id is null then
    insert into collections (slug, title_en, title_fr, description_en, description_fr, rule, share_codes, category_slug, show_on_home, sort, is_published)
    values (p_slug, p_title_en, p_title_fr, nullif(p_desc_en, ''), nullif(p_desc_fr, ''), p_rule, coalesce(p_codes, '{}'), nullif(p_category, ''), p_home, coalesce(p_sort, 0), p_published);
  else
    update collections set slug = p_slug, title_en = p_title_en, title_fr = p_title_fr, description_en = nullif(p_desc_en, ''), description_fr = nullif(p_desc_fr, ''),
      rule = p_rule, share_codes = coalesce(p_codes, '{}'), category_slug = nullif(p_category, ''), show_on_home = p_home, sort = coalesce(p_sort, 0), is_published = p_published
    where id = p_id;
  end if;
end $$;

create or replace function public.save_site_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform app.require_content_admin();
  update site_settings set value = p_value, updated_by = auth.uid(), updated_at = now() where key = p_key;
  if not found then raise exception 'unknown_setting'; end if;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'staff', 'site_setting', p_key, 'site_setting_updated', p_value);
end $$;

-- Share codes for a rule-based collection (newest first unless noted).
create or replace function public.collection_codes(p_slug text, p_limit int default 12)
returns setof text language sql stable security definer set search_path = public as $$
  with c as (select * from collections where slug = p_slug and is_published)
  select x.share_code from (
    select unnest(c.share_codes) as share_code, 0 as score, generate_subscripts(c.share_codes, 1) as ord, null::timestamptz as created from c where c.rule = 'manual'
    union all
    select p.share_code, 0, 0, p.created_at from c, products p join categories cat on cat.id = p.category_id
      where c.rule = 'category' and cat.slug = c.category_slug and p.status = 'published'
    union all
    select p.share_code, 0, 0, p.created_at from c, products p where c.rule = 'newest' and p.status = 'published'
    union all
    select p.share_code, count(oi.id), 0, max(p.created_at) from c, products p
      join product_offers po on po.product_id = p.id join order_items oi on oi.offer_id = po.id
      join vendor_orders vo on vo.id = oi.vendor_order_id join orders o on o.id = vo.order_id and o.status in ('confirmed', 'completed') and o.created_at > now() - interval '90 days'
      where c.rule = 'popular' and p.status = 'published' group by p.share_code
    union all
    select p.share_code, 0, 0, p.created_at from c, products p join organizations org on org.id = p.organization_id
      left join product_offers po on po.product_id = p.id and po.offer_type = 'rent'
      where c.rule = 'deals' and p.status = 'published' and (jsonb_array_length(coalesce(po.duration_discounts, '[]')) > 0 or jsonb_array_length(org.bulk_discounts) > 0)
  ) x
  join products p on p.share_code = x.share_code and p.status = 'published'
  join organizations o on o.id = p.organization_id and o.status = 'active'
  order by x.score desc, x.ord, x.created desc nulls last
  limit least(greatest(p_limit, 1), 48)
$$;

revoke all on function public.save_site_page(uuid, text, text, text, text, text, text, text, text, boolean),
  public.save_faq(uuid, text, text, text, text, text, smallint, boolean, boolean),
  public.save_collection(uuid, text, text, text, text, text, text, text[], text, boolean, smallint, boolean, boolean),
  public.save_site_setting(text, jsonb) from public, anon;
grant execute on function public.save_site_page(uuid, text, text, text, text, text, text, text, text, boolean),
  public.save_faq(uuid, text, text, text, text, text, smallint, boolean, boolean),
  public.save_collection(uuid, text, text, text, text, text, text, text[], text, boolean, smallint, boolean, boolean),
  public.save_site_setting(text, jsonb) to authenticated;
grant execute on function public.collection_codes(text, int) to anon, authenticated, service_role;

create or replace function public.schema_version() returns int language sql immutable as $$ select 69 $$;
