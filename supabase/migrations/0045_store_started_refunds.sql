-- 0045_store_started_refunds.sql
-- The store's owner can refund its customer (all or part), not only staff. Only for orders
-- where this store is the only seller, so one store never refunds another store's items.
-- The money path is the same as a staff refund: before payout the store's share is taken off
-- what it's owed; after payout it is reversed from the store's Stripe transfer.

alter table public.refunds add column if not exists approved_by_store uuid references public.organizations (id);

create or replace function app.is_refund_staff(p_profile uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_roles where profile_id = p_profile and role in ('finance', 'admin', 'super_admin'));
$$;

-- Staff with a money role, or the owner of the order's only store.
create or replace function app.can_approve_refund(p_order_id uuid, p_approver uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select app.is_refund_staff(p_approver)
    or (
      (select count(distinct vo.organization_id) from vendor_orders vo where vo.order_id = p_order_id) = 1
      and exists (select 1 from vendor_orders vo join organization_members m on m.organization_id = vo.organization_id
                  where vo.order_id = p_order_id and m.profile_id = p_approver and m.role = 'owner')
      and not exists (select 1 from orders o where o.id = p_order_id and o.customer_profile_id = p_approver)
    );
$$;

create or replace function public.record_refund(
  p_order_id uuid, p_amount_cents int, p_reason text, p_stripe_refund_id text, p_approver uuid, p_is_sandbox boolean,
  p_after_payout boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_payment record;
  v_refunded int;
  v_refund uuid;
  v_tx uuid;
  v_tax_part int;
  v_vendor_total int := 0;
  sp record;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if not app.can_approve_refund(p_order_id, p_approver) then raise exception 'not_authorized'; end if;
  select * into v_payment from payments where order_id = p_order_id and status = 'succeeded' order by created_at limit 1;
  if v_payment.id is null then raise exception 'no_payment'; end if;
  if not p_after_payout and exists (select 1 from vendor_settlements s join vendor_orders vo on vo.id = s.vendor_order_id where vo.order_id = p_order_id)
    then raise exception 'vendor_already_paid'; end if;
  select coalesce(sum(amount_cents), 0) into v_refunded from refunds where payment_id = v_payment.id and status = 'succeeded';
  if p_amount_cents < 1 or v_refunded + p_amount_cents > v_payment.amount_cents then raise exception 'invalid_amount'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;

  insert into refunds (payment_id, amount_cents, reason, stripe_refund_id, status, approved_by, approved_by_store)
  values (v_payment.id, p_amount_cents, p_reason, p_stripe_refund_id, 'succeeded', p_approver,
          case when not app.is_refund_staff(p_approver) then (select vo.organization_id from vendor_orders vo where vo.order_id = p_order_id limit 1) end)
  returning id into v_refund;

  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Refund on order ' || o.order_number, 'refund', v_refund::text, p_is_sandbox) returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '1000', p_amount_cents);
  if o.tax_cents > 0 then
    v_tax_part := least(p_amount_cents, round(p_amount_cents::numeric * o.tax_cents / v_payment.amount_cents)::int);
    if v_tax_part > 0 then
      insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '2200', v_tax_part);
    end if;
  end if;
  for sp in select * from public.refund_split(p_order_id, p_amount_cents) loop
    if sp.vendor_cents > 0 then
      insert into ledger_entries (transaction_id, account_code, organization_id, debit_cents) values (v_tx, '2000', sp.organization_id, sp.vendor_cents);
      v_vendor_total := v_vendor_total + sp.vendor_cents;
    end if;
  end loop;
  if p_amount_cents - coalesce(v_tax_part, 0) - v_vendor_total > 0 then
    insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '4000', p_amount_cents - coalesce(v_tax_part, 0) - v_vendor_total);
  end if;

  if v_refunded + p_amount_cents = v_payment.amount_cents and o.status in ('confirmed', 'pending_payment') then
    update orders set status = 'cancelled' where id = p_order_id;
    update reservations r set status = 'released'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where r.order_item_id = oi.id and vo.order_id = p_order_id and r.status in ('held', 'confirmed');
    update rental_bookings rb set status = 'cancelled'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where rb.order_item_id = oi.id and vo.order_id = p_order_id and rb.status in ('pending_payment', 'confirmed');
    update deposits d set status = 'released'
    from vendor_orders vo where d.vendor_order_id = vo.id and vo.order_id = p_order_id and d.status = 'pending';
    insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
    values ('order', p_order_id, o.status, 'cancelled', p_approver, 'refunded: ' || p_reason);
  end if;
  return v_refund;
end $$;

-- For the store's order cards: what the owner may still refund on each order.
create or replace function public.store_refundable(p_org uuid, p_order_numbers text[])
returns table (order_number text, charged_cents int, refunded_cents int, refundable_cents int, store_paid boolean)
language sql stable security definer set search_path = public as $$
  select o.order_number, p.amount_cents,
    coalesce((select sum(r.amount_cents) from refunds r where r.payment_id = p.id and r.status = 'succeeded'), 0)::int,
    (p.amount_cents - coalesce((select sum(r.amount_cents) from refunds r where r.payment_id = p.id and r.status = 'succeeded'), 0))::int,
    exists (select 1 from vendor_settlements s where s.vendor_order_id = vo.id)
  from orders o
  join vendor_orders vo on vo.order_id = o.id and vo.organization_id = p_org
  join lateral (select * from payments x where x.order_id = o.id and x.status = 'succeeded' order by x.created_at limit 1) p on true
  where o.order_number = any (p_order_numbers)
    and exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid() and m.role = 'owner')
    and (select count(distinct v2.organization_id) from vendor_orders v2 where v2.order_id = o.id) = 1
    and o.customer_profile_id is distinct from auth.uid();
$$;
revoke execute on function public.store_refundable(uuid, text[]) from public, anon;
grant execute on function public.store_refundable(uuid, text[]) to authenticated;
