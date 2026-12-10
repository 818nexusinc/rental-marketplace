-- 0053_store_insights.sql
-- Vendor dashboard numbers (spec §78): per month and per item, from the store's own paid
-- orders (demo orders left out), refunds, offline bookings and share events. Owners, managers
-- and finance members only; amounts in cents. Read-only.

create or replace function public.store_insights(p_org uuid, p_months int default 12)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_from date; v_result jsonb;
begin
  if not app.is_org_member(p_org, '{owner,manager,finance}') then raise exception 'not_allowed'; end if;
  if p_months < 1 or p_months > 36 then raise exception 'months_out_of_range'; end if;
  v_from := (date_trunc('month', now() at time zone 'America/Moncton') - make_interval(months => p_months - 1))::date;

  with paid as (
    select o.id as order_id, o.order_number, o.customer_profile_id, (o.created_at at time zone 'America/Moncton')::date as day,
           vo.id as vo_id, vo.commission_cents, oi.offer_type, oi.line_subtotal_cents, oi.quantity, oi.offer_id, oi.id as item_id,
           (select po.product_id from product_offers po where po.id = oi.offer_id) as product_id
    from orders o join vendor_orders vo on vo.order_id = o.id and vo.organization_id = p_org join order_items oi on oi.vendor_order_id = vo.id
    where not o.is_demo and o.status in ('confirmed', 'partially_fulfilled', 'completed', 'cancelled')
      and exists (select 1 from payments p where p.order_id = o.id and p.status = 'succeeded')
      and (o.created_at at time zone 'America/Moncton')::date >= v_from
  ), refunded as (
    select p.order_id, sum(r.amount_cents) as cents from refunds r join payments p on p.id = r.payment_id
    where r.status = 'succeeded' and p.order_id in (select order_id from paid) group by p.order_id
  ), giveaways as (
    select count(*) as n from orders o join vendor_orders vo on vo.order_id = o.id and vo.organization_id = p_org
    join order_items oi on oi.vendor_order_id = vo.id join sale_fulfilments sf on sf.order_item_id = oi.id
    where oi.line_subtotal_cents = 0 and sf.status = 'completed' and not o.is_demo and (o.created_at at time zone 'America/Moncton')::date >= v_from
  ), rental_days as (
    select pd.product_id, sum(greatest(1, ceil(extract(epoch from (rb.ends_at - rb.starts_at)) / 86400.0))::int * pd.quantity) as days
    from paid pd join rental_bookings rb on rb.order_item_id = pd.item_id
    where rb.status not in ('cancelled', 'requested') group by pd.product_id
  ), offline as (
    select b.product_id, count(*) as n, sum(b.ends_on - b.starts_on + 1) * 1 as days, coalesce(sum(b.amount_cents), 0) as cents
    from listing_blocks b where b.organization_id = p_org and b.kind = 'offline_booking' and b.cancelled_at is null and b.starts_on >= v_from
    group by b.product_id
  ), months as (
    select to_char(m, 'YYYY-MM') as month from generate_series(v_from, (now() at time zone 'America/Moncton')::date, interval '1 month') m
  ), by_month as (
    select mo.month,
      coalesce(sum(pd.line_subtotal_cents) filter (where pd.offer_type = 'rent'), 0) as rental_cents,
      coalesce(sum(pd.line_subtotal_cents) filter (where pd.offer_type = 'sale'), 0) as sale_cents,
      count(distinct pd.order_id) as orders,
      coalesce((select sum(rf.cents) from refunded rf join paid x on x.order_id = rf.order_id where to_char(x.day, 'YYYY-MM') = mo.month), 0) as refunded_cents,
      coalesce((select sum(distinct_vo.c) from (select distinct pd2.vo_id, pd2.commission_cents as c from paid pd2 where to_char(pd2.day, 'YYYY-MM') = mo.month) distinct_vo), 0) as commission_cents
    from months mo left join paid pd on to_char(pd.day, 'YYYY-MM') = mo.month
    group by mo.month order by mo.month
  ), products_list as (
    select p.id, p.title, p.share_code, ip.quantity_on_hand from products p join inventory_pools ip on ip.product_id = p.id
    where p.organization_id = p_org and p.status in ('published', 'paused')
  ), by_item as (
    select pl.id, pl.title, pl.share_code, pl.quantity_on_hand,
      coalesce((select sum(pd.line_subtotal_cents) from paid pd where pd.product_id = pl.id), 0) as revenue_cents,
      coalesce((select count(distinct pd.order_id) from paid pd where pd.product_id = pl.id), 0) as orders,
      coalesce((select rd.days from rental_days rd where rd.product_id = pl.id), 0) as rented_days,
      coalesce((select o.days from offline o where o.product_id = pl.id), 0) as offline_days,
      coalesce((select count(*) filter (where se.event = 'visit') from share_events se where se.product_id = pl.id and se.occurred_at >= v_from), 0) as visits
    from products_list pl
  )
  select jsonb_build_object(
    'from', v_from,
    'months', (select coalesce(jsonb_agg(to_jsonb(bm)), '[]') from by_month bm),
    'items', (select coalesce(jsonb_agg(to_jsonb(bi) order by bi.revenue_cents desc, bi.title), '[]') from by_item bi),
    'totals', jsonb_build_object(
      'orders', (select count(distinct order_id) from paid),
      'customers', (select count(distinct customer_profile_id) from paid),
      'repeat_customers', (select count(*) from (select customer_profile_id from paid group by customer_profile_id having count(distinct order_id) > 1) r),
      'gross_cents', (select coalesce(sum(line_subtotal_cents), 0) from paid),
      'refunded_cents', (select coalesce(sum(cents), 0) from refunded),
      'commission_cents', (select coalesce(sum(c), 0) from (select distinct vo_id, commission_cents as c from paid) x),
      'giveaways', (select n from giveaways),
      'offline_bookings', (select coalesce(sum(n), 0) from offline),
      'offline_cents', (select coalesce(sum(cents), 0) from offline),
      'days_in_period', ((now() at time zone 'America/Moncton')::date - v_from + 1)
    )
  ) into v_result;
  return v_result;
end $$;
revoke execute on function public.store_insights(uuid, int) from public, anon;
grant execute on function public.store_insights(uuid, int) to authenticated;
