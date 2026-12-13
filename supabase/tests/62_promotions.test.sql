-- Promotions: promo codes, reward points, featured listings, cart reminders, related listings.
\set ON_ERROR_STOP on
create temp table pm (k text primary key, v text);
grant all on pm to authenticated, service_role, anon;
insert into pm select 'product', p.id::text from products p join organizations o on o.id = p.organization_id and o.status = 'active'
  where p.status = 'published' order by p.created_at limit 1;
insert into pm select 'code', share_code from products where id = (select v::uuid from pm where k = 'product');
insert into pm select 'org', organization_id::text from products where id = (select v::uuid from pm where k = 'product');
insert into pm select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from pm where k = 'org') and m.role = 'owner';
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000b7001', 'buyer@promo.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000b7001', 'Promo Buyer') on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', (select v from pm where k = 'owner'), false);
do $$ begin
  perform public.save_promo_code((select v::uuid from pm where k = 'org'), null, 'welcome10', 10::smallint, null, 'both', 2000, null, null, null, true, true);
  perform public.request_featured((select v::uuid from pm where k = 'product'), current_date, current_date + 7, 5000);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000b7001', false);
do $$ begin
  assert public.check_promo((select v from pm where k = 'code'), 'WELCOME10', 10000, 'rent') = 1000, '10% off';
  assert public.check_promo((select v from pm where k = 'code'), 'WELCOME10', 1000, 'rent') = 0, 'below minimum';
  assert public.check_promo((select v from pm where k = 'code'), 'NOPE', 10000, 'rent') = 0, 'unknown code';
end $$;
reset role;

-- Once per customer: a redemption on a live order uses it up.
insert into orders (id, order_number, customer_profile_id, status, subtotal_cents, total_charged_cents)
values ('00000000-0000-0000-0000-0000000b7011', 'RM-B7011B7011', '00000000-0000-0000-0000-0000000b7001', 'confirmed', 9000, 9000);
set role service_role;
select public.redeem_promo('00000000-0000-0000-0000-0000000b7011', (select v::uuid from pm where k = 'org'), 'welcome10', '00000000-0000-0000-0000-0000000b7001', 1000);
reset role;
do $$ begin
  assert app.promo_discount_cents('WELCOME10', (select v::uuid from pm where k = 'org'), 10000, '00000000-0000-0000-0000-0000000b7001', 'rent') = 0, 'used once';
end $$;

-- Points on completion, once.
update orders set status = 'completed' where id = '00000000-0000-0000-0000-0000000b7011';
update orders set status = 'completed', updated_at = now() where id = '00000000-0000-0000-0000-0000000b7011';
do $$ begin
  assert (select sum(delta) from reward_points where profile_id = '00000000-0000-0000-0000-0000000b7001') = 90, 'points';
end $$;

-- Featured: staff approve; anyone sees it; counting is server-only.
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000b7001', 'admin');
set role authenticated;
do $$ begin perform public.decide_featured((select id from featured_listings order by created_at desc limit 1), true, 25, null); end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  assert (select count(*) from public.active_featured(8)) >= 1, 'featured shown';
  begin perform public.featured_event(array[(select id from public.active_featured(1))], true); assert false, 'anon counts';
  exception when insufficient_privilege then null; end;
  perform public.related_listings((select v from pm where k = 'code'), 6);
end $$;
reset role;
delete from staff_roles where profile_id = '00000000-0000-0000-0000-0000000b7001';
set role service_role;
do $$ begin perform public.carts_to_remind(); end $$;
reset role;
select 'promotions invariants passed';
