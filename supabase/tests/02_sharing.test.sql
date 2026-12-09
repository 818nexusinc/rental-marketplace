-- Pilot categories, listing review, share codes and the public read model.
\set ON_ERROR_STOP on
begin;

do $$ begin
  assert (select count(*) from public.categories where pilot_rank between 1 and 20) = 20, '20 pilot categories';
  assert (select count(*) from public.categories where pilot_rank is not null and (name_fr is null or name_fr = '')) = 0, 'French names present';
  assert (select listing_review_required from public.categories where slug = 'baby-kids'), 'baby-kids needs review';
  assert (select is_open from public.market_regions where province = 'NB'), 'NB open';
end $$;

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c1');
insert into public.organizations (id, kind, display_name, created_by, status, handle)
values ('c1000000-0000-0000-0000-000000000001', 'individual', 'Moncton Party Rentals', '00000000-0000-0000-0000-0000000000c1', 'active', 'moncton-party');

insert into public.products (id, organization_id, category_id, title, photo_paths)
select 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', id, 'Folding tables',
       '{c1000000-0000-0000-0000-000000000001/tables.webp}'
from public.categories where slug = 'party-event';
insert into public.product_offers (product_id, offer_type, daily_rate_cents) values ('c2000000-0000-0000-0000-000000000001', 'rent', 1200);
update public.products set status = 'published' where id = 'c2000000-0000-0000-0000-000000000001';

-- Draft listing must stay out of the public view
insert into public.products (organization_id, category_id, title)
select 'c1000000-0000-0000-0000-000000000001', id, 'Draft tent' from public.categories where slug = 'party-event';

-- Trusted server path (service role / migrations) may publish into a review category.
do $$
declare v_status text;
begin
  insert into public.products (id, organization_id, category_id, title, photo_paths)
  select 'c2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', id, 'Travel crib',
         '{c1000000-0000-0000-0000-000000000001/crib.webp}'
  from public.categories where slug = 'baby-kids';
  insert into public.product_offers (product_id, offer_type, daily_rate_cents) values ('c2000000-0000-0000-0000-000000000002', 'rent', 900);
  update public.products set status = 'published' where id = 'c2000000-0000-0000-0000-000000000002';
  select status into v_status from public.products where id = 'c2000000-0000-0000-0000-000000000002';
  -- As the postgres superuser the trigger allows publishing (trusted server path).
  assert v_status = 'published', 'trusted path may publish';
end $$;

do $$ begin
  assert (select share_code ~ '^[0-9A-HJKMNP-TV-Z]{8}$' from public.products where id = 'c2000000-0000-0000-0000-000000000001'), 'share code format';
  assert (select count(*) from public.public_listings where vendor_handle = 'moncton-party') = 2, 'only published listings are public';
  assert (select daily_rate_cents from public.public_listings where title = 'Folding tables') = 1200, 'rent price exposed';
end $$;

-- Visits dedupe per visitor/day/channel
insert into public.share_events (organization_id, product_id, channel, event, visitor_hash)
values ('c1000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'facebook', 'visit', 'h1');
do $$ begin
  begin
    insert into public.share_events (organization_id, product_id, channel, event, visitor_hash)
    values ('c1000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'facebook', 'visit', 'h1');
    raise exception 'expected duplicate visit to fail';
  exception when unique_violation then null;
  end;
end $$;

commit;

-- Anonymous visitors can read the public views but not the base tables
grant usage on schema public to anon;
set role anon;
do $$ begin
  assert (select count(*) from public.public_listings) >= 1, 'anon reads public listings';
  assert (select count(*) from public.public_storefronts where handle = 'moncton-party') = 1, 'anon reads storefront';
end $$;
do $$ begin
  begin
    perform 1 from public.addresses;
    raise exception 'anon must not read addresses';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- A vendor (non-staff, non-superuser) publishing into a review category is held for review
grant usage on schema public, auth to authenticated;
grant select, insert, update on public.products, public.product_offers to authenticated;
grant select on public.categories, public.organizations to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
insert into public.products (id, organization_id, category_id, title, photo_paths)
select 'c2000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', id, 'Stroller',
       '{c1000000-0000-0000-0000-000000000001/stroller.webp}'
from public.categories where slug = 'baby-kids';
insert into public.product_offers (product_id, offer_type, daily_rate_cents) values ('c2000000-0000-0000-0000-000000000003', 'rent', 800);
update public.products set status = 'published' where id = 'c2000000-0000-0000-0000-000000000003';
reset role;
do $$ begin
  assert (select status from public.products where id = 'c2000000-0000-0000-0000-000000000003') = 'pending_review', 'held for review';
end $$;

\echo 'sharing invariants passed'

-- Search over the public view (browse page)
set role anon;
do $$ begin
  assert (select count(*) from public.public_listings where search_tsv @@ websearch_to_tsquery('simple', 'folding')) = 1, 'keyword search';
  assert (select category_rank from public.public_listings where title = 'Folding tables') = 2, 'category rank exposed';
end $$;
reset role;
\echo 'search invariants passed'
