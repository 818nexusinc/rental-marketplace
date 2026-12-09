-- 0042_store_order_refunds.sql
-- Stores see the money side of refunds on their orders: how much the customer got back, and
-- how much was taken back from the store's payout (transfer reversals). Members of the store only.

create or replace function public.store_order_refunds(p_org uuid, p_order_numbers text[])
returns table (order_number text, refunded_cents int, reversed_cents int, last_refund_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.order_number,
    coalesce((select sum(r.amount_cents) from refunds r join payments p on p.id = r.payment_id
              where p.order_id = o.id and r.status = 'succeeded'), 0)::int,
    coalesce((select sum(tr.amount_cents) from transfer_reversals tr where tr.vendor_order_id = vo.id), 0)::int,
    (select max(r.created_at) from refunds r join payments p on p.id = r.payment_id where p.order_id = o.id and r.status = 'succeeded')
  from orders o join vendor_orders vo on vo.order_id = o.id
  where vo.organization_id = p_org and o.order_number = any (p_order_numbers)
    and exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid())
    and exists (select 1 from refunds r join payments p on p.id = r.payment_id where p.order_id = o.id and r.status = 'succeeded');
$$;
revoke execute on function public.store_order_refunds(uuid, text[]) from public, anon;
grant execute on function public.store_order_refunds(uuid, text[]) to authenticated;
