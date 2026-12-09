-- 0040_my_passport.sql
-- Customers see what stores see about them: the same summary stores get on order cards, and
-- each store's rating with its note and the store's name. Read-only, own data only.

create or replace function public.my_passport()
returns table (customer_name text, member_since date, verified_kinds text[], test_kinds text[],
               completed_rentals int, completed_purchases int, late_returns int, problem_returns int, address_source text,
               rating_avg numeric, rating_count int)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as pid where auth.uid() is not null),
  latest as (
    select distinct on (vr.kind, vr.is_sandbox) vr.kind::text as kind, vr.is_sandbox, vr.outcome, vr.expires_at
    from verification_records vr where vr.profile_id = (select pid from me)
    order by vr.kind, vr.is_sandbox, vr.decided_at desc
  ), done as (
    select rb.status as r_status, rb.returned_at, rb.ends_at, sf.status as s_status
    from orders o
    join vendor_orders vo on vo.order_id = o.id
    join order_items oi on oi.vendor_order_id = vo.id
    left join rental_bookings rb on rb.order_item_id = oi.id
    left join sale_fulfilments sf on sf.order_item_id = oi.id
    where o.customer_profile_id = (select pid from me) and not o.is_demo
  )
  select app.short_name(p.display_name), p.created_at::date,
    coalesce((select array_agg(l.kind order by l.kind) from latest l where not l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    (select count(*) from done d where d.r_status in ('returned', 'completed'))::int,
    (select count(*) from done d where d.s_status = 'completed')::int,
    (select count(*) from done d where d.returned_at > d.ends_at + interval '1 day')::int,
    (select count(*) from done d where d.r_status = 'disputed')::int,
    app.address_source(p.id),
    (select round(avg(r.rating), 1) from customer_ratings r where r.customer_profile_id = p.id),
    (select count(*) from customer_ratings r where r.customer_profile_id = p.id)::int
  from me join profiles p on p.id = me.pid;
$$;
revoke execute on function public.my_passport() from public, anon;
grant execute on function public.my_passport() to authenticated;

create or replace function public.my_customer_ratings()
returns table (store_name text, rating smallint, note text, rated_at timestamptz, order_number text)
language sql stable security definer set search_path = public as $$
  select org.display_name, r.rating, r.note, r.created_at, o.order_number
  from customer_ratings r
  join organizations org on org.id = r.organization_id
  join vendor_orders vo on vo.id = r.vendor_order_id
  join orders o on o.id = vo.order_id
  where r.customer_profile_id = auth.uid()
  order by r.created_at desc;
$$;
revoke execute on function public.my_customer_ratings() from public, anon;
grant execute on function public.my_customer_ratings() to authenticated;
