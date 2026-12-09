-- Trust Passport "transaction history" and "vendor performance" (spec §16), from order records only.
-- Public: a store's completed orders and how long it has been on the platform.
-- Private: a customer's track record, shown only to a store that has an order from them, with
-- verification kinds (never documents, numbers or addresses).

-- Store orders that finished (item returned or handed over), demo orders left out.
create or replace function app.completed_vendor_orders(p_org uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct vo.id)::int
  from vendor_orders vo
  join orders o on o.id = vo.order_id and not o.is_demo
  join order_items oi on oi.vendor_order_id = vo.id
  left join rental_bookings rb on rb.order_item_id = oi.id
  left join sale_fulfilments sf on sf.order_item_id = oi.id
  where vo.organization_id = p_org
    and (rb.status in ('returned', 'completed') or sf.status = 'completed');
$$;

create or replace function public.store_track_record(p_handle text default null, p_share_code text default null)
returns table (completed_orders int, on_platform_since date)
language sql stable security definer set search_path = public as $$
  select app.completed_vendor_orders(org.id), org.created_at::date
  from organizations org
  where org.status = 'active' and org.id = coalesce(
    (select o.id from organizations o where p_handle is not null and o.handle = p_handle),
    (select p.organization_id from products p where p_share_code is not null and p.share_code = p_share_code and p.status = 'published'));
$$;
grant execute on function public.store_track_record(text, text) to anon, authenticated;

-- For a store member: the customers behind some of the store's orders.
-- verified_kinds counts only live (not test-mode) checks; test_kinds lists test-mode ones separately.
create or replace function public.customer_passports(p_org uuid, p_order_numbers text[])
returns table (order_number text, customer_name text, member_since date, verified_kinds text[], test_kinds text[],
               completed_rentals int, completed_purchases int, late_returns int, problem_returns int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select o.order_number, o.customer_profile_id as pid
    from orders o join vendor_orders vo on vo.order_id = o.id
    where vo.organization_id = p_org and o.order_number = any (p_order_numbers)
      and exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid())
  ), latest as (
    select distinct on (vr.profile_id, vr.kind, vr.is_sandbox) vr.profile_id, vr.kind::text as kind, vr.is_sandbox, vr.outcome, vr.expires_at
    from verification_records vr where vr.profile_id in (select pid from mine)
    order by vr.profile_id, vr.kind, vr.is_sandbox, vr.decided_at desc
  ), done as (
    select o.customer_profile_id as pid, rb.status as r_status, rb.returned_at, rb.ends_at, sf.status as s_status
    from orders o
    join vendor_orders vo on vo.order_id = o.id
    join order_items oi on oi.vendor_order_id = vo.id
    left join rental_bookings rb on rb.order_item_id = oi.id
    left join sale_fulfilments sf on sf.order_item_id = oi.id
    where o.customer_profile_id in (select pid from mine) and not o.is_demo
  )
  select m.order_number, app.short_name(p.display_name), p.created_at::date,
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.profile_id = m.pid and not l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.profile_id = m.pid and l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    (select count(*) from done d where d.pid = m.pid and d.r_status in ('returned', 'completed'))::int,
    (select count(*) from done d where d.pid = m.pid and d.s_status = 'completed')::int,
    (select count(*) from done d where d.pid = m.pid and d.returned_at > d.ends_at + interval '1 day')::int,
    (select count(*) from done d where d.pid = m.pid and d.r_status = 'disputed')::int
  from mine m join profiles p on p.id = m.pid;
$$;
revoke execute on function public.customer_passports(uuid, text[]) from public, anon;
grant execute on function public.customer_passports(uuid, text[]) to authenticated;
