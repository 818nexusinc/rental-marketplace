-- Scheduled housekeeping: stale unpaid orders, expired giveaway claims, rental reminders, lapsed holds.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0e1', 'housekeeping-customer@example.test');

create temp table hk (k text primary key, v text);
grant all on hk to authenticated, service_role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Spare cooler', '', 'good', null, null,
    array[v_org || '/cooler.webp'], null, '{"sale_price_cents": 0}', 1, true);
  insert into hk values ('give', r.share_code);
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Camp stove', '', 'new', null, null,
    array[v_org || '/stove.webp'], null, '{"sale_price_cents": 5000}', 1, true);
  insert into hk values ('sale', r.share_code), ('sale_product', r.product_id);
end $$;

-- Server-only.
do $$ begin
  perform public.expire_giveaway_claims(14);
  assert false, 'authenticated must not run housekeeping';
exception when insufficient_privilege then null;
end $$;
reset role;

do $$ begin
  assert not has_function_privilege('anon', 'public.stale_unpaid_orders(int, int)', 'execute'), 'server-only';
  assert not has_function_privilege('authenticated', 'public.rental_reminders_due(text)', 'execute'), 'server-only';
  assert not has_function_privilege('authenticated', 'public.release_expired_holds()', 'execute'), 'server-only';
end $$;

-- Giveaway claims: released after the grace period, not before.
set role service_role;
do $$
declare a record;
begin
  select * into a from public.claim_giveaway('00000000-0000-0000-0000-00000000c0e1', (select v from hk where k = 'give'), '{"title":"Spare cooler"}');
  insert into hk values ('give_order', a.order_id);
  assert public.listing_sale_stock((select v from hk where k = 'give')) = 0, 'claimed';
  assert not exists (select 1 from public.expire_giveaway_claims(14)), 'fresh claim stays';
  begin
    perform public.expire_giveaway_claims(1);
    assert false, 'grace period has a floor';
  exception when others then assert sqlerrm = 'too_short', sqlerrm;
  end;
end $$;
reset role;

update sale_fulfilments sf set created_at = now() - interval '15 days'
from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
where sf.order_item_id = oi.id and vo.order_id = (select v::uuid from hk where k = 'give_order');

set role service_role;
do $$
declare v_order uuid := (select v::uuid from hk where k = 'give_order'); v_ids uuid[];
begin
  select array_agg(order_id) into v_ids from public.expire_giveaway_claims(14);
  assert v_ids = array[v_order], 'stale claim released: ' || coalesce(v_ids::text, 'none');
  assert (select status from orders where id = v_order) = 'cancelled', 'order cancelled';
  assert public.listing_sale_stock((select v from hk where k = 'give')) = 1, 'item back in stock';
  assert exists (select 1 from order_status_history where subject_id = v_order and actor_kind = 'system'), 'system history';
  assert not exists (select 1 from public.expire_giveaway_claims(14)), 'runs twice safely';
end $$;

-- Unpaid purchase: listed only once its hold has lapsed and it is old enough.
do $$
declare r record;
begin
  select * into r from public.create_sale_order('00000000-0000-0000-0000-00000000c0e1', (select v from hk where k = 'sale'), 1, '{}', 5000, 500, 0, true);
  insert into hk values ('sale_order', r.order_id);
  assert not exists (select 1 from public.stale_unpaid_orders() s where s.order_id = r.order_id), 'checkout still open';
end $$;
reset role;

update orders set created_at = now() - interval '2 hours' where id = (select v::uuid from hk where k = 'sale_order');
set role service_role;
do $$ begin
  assert not exists (select 1 from public.stale_unpaid_orders() s where s.order_id = (select v::uuid from hk where k = 'sale_order')),
    'hold still live';
end $$;
reset role;
update reservations r set hold_expires_at = now() - interval '1 hour'
from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
where r.order_item_id = oi.id and vo.order_id = (select v::uuid from hk where k = 'sale_order');

set role service_role;
do $$
declare v_order uuid := (select v::uuid from hk where k = 'sale_order');
begin
  assert exists (select 1 from public.stale_unpaid_orders() s where s.order_id = v_order), 'stale unpaid order found';
  -- The order's own hold is not touched by the lapsed-holds sweep: cancel_unpaid_order needs it.
  perform public.release_expired_holds();
  assert exists (select 1 from reservations r join order_items oi on oi.id = r.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = v_order and r.status = 'held'), 'order hold kept';
  assert public.cancel_unpaid_order(v_order, 'checkout expired'), 'cancelled';
  assert not exists (select 1 from public.stale_unpaid_orders() s where s.order_id = v_order), 'gone after cancel';
end $$;
reset role;

-- Lapsed hold that never became an order line.
select app.reserve_pool((select id from inventory_pools where product_id = (select v::uuid from hk where k = 'sale_product')),
  1, 'sale', tstzrange(now(), 'infinity', '[)'), null, now() + interval '1 second') as lone_hold \gset
update reservations set hold_expires_at = now() - interval '1 minute' where id = :'lone_hold';
set role service_role;
do $$ begin
  assert public.release_expired_holds() >= 1, 'lapsed hold released';
end $$;
reset role;
select status = 'expired' as lone_hold_expired from reservations where id = :'lone_hold' \gset
\if :lone_hold_expired
\else
  select 1/0 as lone_hold_not_expired;
\endif

-- Rental reminders: pick-ups and returns due today or tomorrow, Atlantic time.
create temp table hk_booking as select rb.id, rb.status, rb.starts_at, rb.ends_at from rental_bookings rb limit 1;
grant select on hk_booking to service_role;
do $$ begin assert (select count(*) from hk_booking) = 1, 'need a booking from earlier tests'; end $$;
update rental_bookings rb set status = 'confirmed',
  starts_at = date_trunc('day', now() at time zone 'America/Moncton') at time zone 'America/Moncton' + interval '1 day 10 hours',
  ends_at = date_trunc('day', now() at time zone 'America/Moncton') at time zone 'America/Moncton' + interval '4 days'
from hk_booking h where rb.id = h.id;
update orders o set status = 'confirmed' from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
where oi.id = (select order_item_id from rental_bookings where id = (select id from hk_booking)) and o.id = vo.order_id
  and o.status not in ('confirmed', 'partially_fulfilled');

set role service_role;
do $$
declare v_id uuid := (select id from hk_booking);
begin
  assert exists (select 1 from public.rental_reminders_due() d where d.booking_id = v_id and d.kind = 'pickup'
    and d.due_on = (now() at time zone 'America/Moncton')::date + 1), 'pick-up tomorrow';
  assert not exists (select 1 from public.rental_reminders_due() d where d.booking_id = v_id and d.kind = 'return'), 'not out yet';
end $$;
reset role;

update rental_bookings set status = 'active',
  ends_at = date_trunc('day', now() at time zone 'America/Moncton') at time zone 'America/Moncton' + interval '1 day 12 hours'
where id = (select id from hk_booking);
set role service_role;
do $$
declare v_id uuid := (select id from hk_booking);
begin
  assert exists (select 1 from public.rental_reminders_due() d where d.booking_id = v_id and d.kind = 'return'), 'return due tomorrow';
  assert not exists (select 1 from public.rental_reminders_due() d where d.booking_id = v_id and d.kind = 'pickup'), 'already picked up';
end $$;
reset role;
update rental_bookings set ends_at = date_trunc('day', now() at time zone 'America/Moncton') at time zone 'America/Moncton' + interval '5 days'
where id = (select id from hk_booking);
set role service_role;
do $$ begin
  assert not exists (select 1 from public.rental_reminders_due() d where d.booking_id = (select id from hk_booking)), 'not due yet';
end $$;
reset role;

-- Restore the borrowed booking.
update rental_bookings rb set status = h.status, starts_at = h.starts_at, ends_at = h.ends_at from hk_booking h where rb.id = h.id;

-- Run log: staff-readable only.
set role service_role;
insert into housekeeping_runs (job, result) values ('housekeeping', '{"ok": true}');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0e1', false);
do $$ begin assert not exists (select 1 from housekeeping_runs), 'customers cannot read the run log'; end $$;
reset role;
select 'housekeeping invariants passed';
