-- 0005_nb_pilot_and_sharing.sql
-- New Brunswick provincial pilot: the 20 pilot categories (English and French), vendor
-- storefront handles, shareable listing links, and share/visit attribution for vendors.

-- ---------------------------------------------------------------------------
-- Market configuration: which provinces are open for orders.
-- ---------------------------------------------------------------------------

create table public.market_regions (
  province char(2) primary key,
  name_en text not null,
  name_fr text not null,
  is_open boolean not null default false,
  sales_tax_note text,
  opened_at timestamptz
);

insert into public.market_regions (province, name_en, name_fr, is_open, sales_tax_note) values
  ('NB', 'New Brunswick', 'Nouveau-Brunswick', true, 'HST 15%'),
  ('NS', 'Nova Scotia', 'Nouvelle-Écosse', false, null),
  ('PE', 'Prince Edward Island', 'Île-du-Prince-Édouard', false, null),
  ('NL', 'Newfoundland and Labrador', 'Terre-Neuve-et-Labrador', false, null),
  ('QC', 'Quebec', 'Québec', false, null),
  ('ON', 'Ontario', 'Ontario', false, null);

alter table public.market_regions enable row level security;
create policy market_regions_public_read on public.market_regions for select using (true);

-- ---------------------------------------------------------------------------
-- Categories: pilot ranking, risk tier and listing review.
-- ---------------------------------------------------------------------------

alter table public.categories
  add column pilot_rank smallint unique,
  add column risk_tier text not null default 'medium' check (risk_tier in ('low', 'low_medium', 'medium', 'medium_high', 'high')),
  add column listing_review_required boolean not null default false,
  add column examples_en text,
  add column examples_fr text;

-- Baby & Kids starts with manual listing review: cribs, car seats, strollers and similar products
-- fall under Canadian product safety and recall rules (see docs/KNOWN_LIMITATIONS.md).
insert into public.categories
  (slug, name_en, name_fr, pilot_rank, risk_tier, listing_review_required, deposit_required, min_customer_verification_level, sort_order, examples_en, examples_fr)
values
  ('tools-diy', 'Tools & DIY Equipment', 'Outils et équipement de bricolage', 1, 'medium', false, true, 1, 1, 'Drills, saws, ladders, toolkits', 'Perceuses, scies, échelles, trousses à outils'),
  ('party-event', 'Party & Event Equipment', 'Équipement de fête et d''événement', 2, 'medium', false, true, 1, 2, 'Tables, chairs, tents, decorations', 'Tables, chaises, tentes, décorations'),
  ('photo-video', 'Photography & Videography', 'Photographie et vidéographie', 3, 'medium', false, true, 1, 3, 'Cameras, lenses, tripods, lighting', 'Appareils photo, objectifs, trépieds, éclairage'),
  ('home-garden', 'Home & Garden Equipment', 'Équipement de maison et de jardin', 4, 'medium', false, true, 1, 4, 'Lawn mowers, trimmers, gardening tools', 'Tondeuses, taille-bordures, outils de jardinage'),
  ('electronics', 'Electronics & Technology', 'Électronique et technologie', 5, 'medium', false, true, 1, 5, 'Laptops, monitors, tablets, projectors', 'Ordinateurs portables, écrans, tablettes, projecteurs'),
  ('cleaning', 'Cleaning Equipment', 'Équipement de nettoyage', 6, 'low_medium', false, true, 1, 6, 'Carpet cleaners, steam cleaners, vacuums', 'Nettoyeurs à tapis, nettoyeurs vapeur, aspirateurs'),
  ('camping-outdoor', 'Camping & Outdoor Equipment', 'Équipement de camping et de plein air', 7, 'low', false, false, 1, 7, 'Tents, sleeping bags, camping furniture', 'Tentes, sacs de couchage, mobilier de camping'),
  ('baby-kids', 'Baby & Kids Equipment', 'Équipement pour bébés et enfants', 8, 'medium_high', true, true, 1, 8, 'Strollers, highchairs, travel cribs', 'Poussettes, chaises hautes, lits de voyage'),
  ('furniture', 'Furniture & Home Furnishings', 'Meubles et ameublement', 9, 'low', false, false, 1, 9, 'Sofas, beds, desks, dining sets', 'Canapés, lits, bureaux, ensembles de salle à manger'),
  ('audio-dj-lighting', 'Audio, DJ & Lighting Equipment', 'Équipement audio, DJ et éclairage', 10, 'medium', false, true, 1, 10, 'Speakers, mixers, microphones, lighting', 'Haut-parleurs, consoles de mixage, microphones, éclairage'),
  ('sports-fitness', 'Sports & Fitness Equipment', 'Équipement de sport et de conditionnement physique', 11, 'medium', false, true, 1, 11, 'Exercise bikes, weights, sporting gear', 'Vélos d''exercice, poids, équipement sportif'),
  ('appliances', 'Appliances', 'Électroménagers', 12, 'medium', false, true, 1, 12, 'Refrigerators, freezers, portable AC units', 'Réfrigérateurs, congélateurs, climatiseurs portatifs'),
  ('fashion-accessories', 'Fashion & Accessories', 'Mode et accessoires', 13, 'low', false, false, 1, 13, 'Wedding dresses, suits, handbags', 'Robes de mariée, complets, sacs à main'),
  ('office-business', 'Office & Business Equipment', 'Équipement de bureau et d''affaires', 14, 'low', false, false, 1, 14, 'Printers, office furniture, shredders', 'Imprimantes, mobilier de bureau, déchiqueteuses'),
  ('musical-instruments', 'Musical Instruments', 'Instruments de musique', 15, 'low_medium', false, true, 1, 15, 'Keyboards, guitars, drums, amplifiers', 'Claviers, guitares, batteries, amplificateurs'),
  ('kitchen-catering', 'Commercial Kitchen & Catering Equipment', 'Équipement de cuisine commerciale et de traiteur', 16, 'medium', false, true, 1, 16, 'Mixers, warmers, display cases', 'Batteurs, réchauds, vitrines'),
  ('moving-handling', 'Moving & Material Handling Equipment', 'Équipement de déménagement et de manutention', 17, 'low_medium', false, false, 1, 17, 'Dollies, moving blankets, hand trucks', 'Chariots, couvertures de déménagement, diables'),
  ('arts-crafts', 'Arts, Crafts & Creative Equipment', 'Équipement d''arts, d''artisanat et de création', 18, 'low', false, false, 1, 18, 'Sewing machines, easels, craft cutters', 'Machines à coudre, chevalets, découpeuses d''artisanat'),
  ('education-training', 'Educational & Training Equipment', 'Équipement éducatif et de formation', 19, 'low', false, false, 1, 19, 'Learning kits, whiteboards, training aids', 'Trousses d''apprentissage, tableaux blancs, aides à la formation'),
  ('packaging-shipping', 'Packaging & Shipping Supplies', 'Fournitures d''emballage et d''expédition', 20, 'low', false, false, 1, 20, 'Boxes, reusable crates, pallets, packaging materials', 'Boîtes, caisses réutilisables, palettes, matériel d''emballage')
on conflict (slug) do nothing;

-- Products in a review-required category start as pending_review, never published directly.
-- Not security definer on purpose: current_user must be the caller's role (authenticated vs
-- service_role) for the trusted-server exemption to mean anything.
create or replace function app.enforce_listing_review() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published')
     and exists (select 1 from public.categories c where c.id = new.category_id and c.listing_review_required)
     and not app.has_staff_role('{compliance,admin,super_admin}')
     and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    new.status := 'pending_review';
  end if;
  return new;
end $$;

create trigger products_listing_review before insert or update of status on public.products
  for each row execute function app.enforce_listing_review();

-- ---------------------------------------------------------------------------
-- Shareable identities: vendor storefront handles and listing share codes.
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column handle text unique check (handle ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  add column bio text,
  add column logo_path text,
  add column service_area_text text,
  add column social_profiles jsonb not null default '{}';

-- Short, unguessable-enough code for public links like /l/7KQ2M9XF. Crockford base32,
-- no I, L, O or U, so codes survive being read aloud or typed from a flyer.
create or replace function app.new_share_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes bytea := gen_random_bytes(8);
  code text := '';
  i int;
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return code;
end $$;

alter table public.products
  add column share_code text unique not null default app.new_share_code()
    check (share_code ~ '^[0-9A-HJKMNP-TV-Z]{8}$');

-- ---------------------------------------------------------------------------
-- Share attribution. Visitors are anonymous: we keep a daily salted hash, never IPs.
-- ---------------------------------------------------------------------------

create type public.share_channel as enum (
  'facebook', 'instagram', 'whatsapp', 'x', 'linkedin', 'pinterest', 'tiktok', 'email', 'sms', 'copy_link', 'native', 'qr', 'other'
);

create table public.share_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_id uuid references public.products (id) on delete cascade,  -- null = storefront
  channel public.share_channel not null,
  event text not null check (event in ('share_clicked', 'visit', 'order_started', 'order_confirmed')),
  visitor_hash text,
  locale text,
  order_id uuid references public.orders (id),
  occurred_at timestamptz not null default now()
);
create index share_events_org_idx on public.share_events (organization_id, occurred_at desc);
create index share_events_product_idx on public.share_events (product_id, occurred_at desc) where product_id is not null;
-- One counted visit per visitor, target, channel and day.
create unique index share_events_visit_dedupe on public.share_events
  (organization_id, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid), channel, visitor_hash, ((occurred_at at time zone 'UTC')::date))
  where event = 'visit' and visitor_hash is not null;

alter table public.share_events enable row level security;
create policy share_events_vendor_read on public.share_events for select
  using (app.is_org_member(organization_id) or app.has_staff_role('{admin,super_admin}'));
-- Inserts come from server code with the service role only.

create or replace view public.vendor_share_stats with (security_invoker = true) as
select
  organization_id,
  product_id,
  channel,
  count(*) filter (where event = 'share_clicked') as shares,
  count(*) filter (where event = 'visit') as visits,
  count(*) filter (where event = 'order_started') as orders_started,
  count(*) filter (where event = 'order_confirmed') as orders_confirmed
from public.share_events
group by organization_id, product_id, channel;

-- ---------------------------------------------------------------------------
-- Public read model for share pages: only what a stranger may see. No addresses, no
-- verification evidence, no member list. Badges come from trust_badges (verified only).
-- ---------------------------------------------------------------------------

create or replace function app.org_public_badges(p_org uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct b.kind::text order by b.kind::text), '{}')
  from public.trust_badges b
  where b.organization_id = p_org
     or b.profile_id in (select m.profile_id from public.organization_members m where m.organization_id = p_org and m.role = 'owner');
$$;

create or replace view public.public_listings as
select
  p.share_code,
  p.title,
  p.description,
  p.condition,
  p.photo_paths,
  p.updated_at,
  c.slug as category_slug,
  c.name_en as category_name_en,
  c.name_fr as category_name_fr,
  o.handle as vendor_handle,
  o.display_name as vendor_name,
  o.kind as vendor_kind,
  app.org_public_badges(o.id) as vendor_badges,
  rent.daily_rate_cents,
  rent.weekly_rate_cents,
  rent.deposit_cents,
  sale.sale_price_cents,
  (select a.city from public.fulfilment_locations fl join public.addresses a on a.id = fl.address_id
    where fl.organization_id = o.id and fl.is_active order by fl.created_at limit 1) as vendor_city,
  (select a.province from public.fulfilment_locations fl join public.addresses a on a.id = fl.address_id
    where fl.organization_id = o.id and fl.is_active order by fl.created_at limit 1) as vendor_province
from public.products p
join public.organizations o on o.id = p.organization_id and o.status = 'active'
join public.categories c on c.id = p.category_id and c.is_enabled
left join public.product_offers rent on rent.product_id = p.id and rent.offer_type = 'rent' and rent.is_active
left join public.product_offers sale on sale.product_id = p.id and sale.offer_type = 'sale' and sale.is_active
where p.status = 'published';

create or replace view public.public_storefronts as
select
  o.handle,
  o.display_name,
  o.kind,
  o.bio,
  o.logo_path,
  o.service_area_text,
  o.social_profiles,
  app.org_public_badges(o.id) as badges,
  (select count(*) from public.products p where p.organization_id = o.id and p.status = 'published') as listing_count
from public.organizations o
where o.status = 'active' and o.handle is not null;

grant select on public.public_listings, public.public_storefronts, public.market_regions to anon, authenticated;
