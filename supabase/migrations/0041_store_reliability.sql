-- 0041_store_reliability.sql
-- Public store reliability (Trust Passport for stores): over the last 12 months, how many
-- booking requests the store answered and how fast (median), and how many confirmed orders the
-- store itself cancelled. Counts only; no customer details. Demo orders are left out.

create or replace function public.store_reliability(p_handle text default null, p_share_code text default null)
returns table (requests_received int, requests_answered int, median_answer_minutes int, confirmed_orders int, store_cancellations int)
language sql stable security definer set search_path = public as $$
  with org as (
    select o.id from organizations o
    where o.status = 'active' and o.id = coalesce(
      (select x.id from organizations x where p_handle is not null and x.handle = p_handle),
      (select p.organization_id from products p where p_share_code is not null and p.share_code = p_share_code and p.status = 'published'))
  ), store_orders as (
    select ord.id as order_id, ord.status
    from vendor_orders vo join orders ord on ord.id = vo.order_id
    where vo.organization_id = (select id from org) and not ord.is_demo and ord.created_at > now() - interval '12 months'
  ), requests as (
    select rb.id as booking_id, so.order_id, h.created_at as asked_at,
      least(
        (select min(a.created_at) from order_status_history a
          where a.subject_type = 'rental_booking' and a.subject_id = rb.id and a.from_status = 'requested' and a.to_status = 'pending_payment'),
        (select min(d.created_at) from order_status_history d
          where d.subject_type = 'order' and d.subject_id = so.order_id and d.to_status = 'cancelled' and d.note like 'declined by the vendor%')
      ) as answered_at
    from store_orders so
    join order_items oi on oi.vendor_order_id in (select vo.id from vendor_orders vo where vo.order_id = so.order_id and vo.organization_id = (select id from org))
    join rental_bookings rb on rb.order_item_id = oi.id
    join order_status_history h on h.subject_type = 'rental_booking' and h.subject_id = rb.id and h.to_status = 'requested'
  ), confirmed as (
    select so.order_id,
      exists (select 1 from order_status_history c where c.subject_type = 'order' and c.subject_id = so.order_id
              and c.to_status = 'cancelled' and c.note like 'cancelled by vendor%') as by_store
    from store_orders so
    where so.status in ('confirmed', 'partially_fulfilled', 'completed')
       or (so.status = 'cancelled' and exists (select 1 from order_status_history c where c.subject_type = 'order'
           and c.subject_id = so.order_id and c.from_status = 'confirmed'))
  )
  select
    (select count(*) from requests where asked_at < now() - interval '24 hours' or answered_at is not null)::int,
    (select count(*) from requests where answered_at is not null)::int,
    (select (percentile_cont(0.5) within group (order by extract(epoch from answered_at - asked_at) / 60))::int
       from requests where answered_at is not null),
    (select count(*) from confirmed)::int,
    (select count(*) from confirmed where by_store)::int
  where exists (select 1 from org);
$$;
grant execute on function public.store_reliability(text, text) to anon, authenticated;
