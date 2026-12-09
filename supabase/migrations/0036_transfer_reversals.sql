-- Refunds after the store has been paid.
--
-- Until now a refund was refused once the vendor's share had been transferred. With separate
-- charges and transfers, the platform refunds the customer from its own balance and then
-- reverses the store's share of the refund out of the store's transfer.
--
-- Ledger, per refund (unchanged postings, see record_refund):
--   credit 1000 cash (refund), debit 2200 HST share, debit 2000 vendor share, debit 4000 commission.
-- After payout, the 2000 debit leaves the store owing us its share (a negative payable).
-- Each transfer reversal then posts: debit 1000 cash, credit 2000 vendor, clearing it.
-- If a reversal fails, the negative payable stays visible and a case asks staff to recover it.

create table public.transfer_reversals (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null references public.vendor_orders (id),
  refund_id uuid not null references public.refunds (id),
  stripe_reversal_id text not null unique,
  amount_cents int not null check (amount_cents > 0),
  is_sandbox boolean not null default true,
  created_at timestamptz not null default now(),
  unique (refund_id, vendor_order_id)
);
create index transfer_reversals_vendor_order_idx on public.transfer_reversals (vendor_order_id);

alter table public.transfer_reversals enable row level security;
create policy transfer_reversals_staff on public.transfer_reversals for select
  using (app.has_staff_role('{finance,support,claims_reviewer,admin,super_admin}'));
create policy transfer_reversals_store on public.transfer_reversals for select
  using (exists (select 1 from public.vendor_orders vo where vo.id = vendor_order_id and app.is_org_member(vo.organization_id)));
revoke insert, update, delete on public.transfer_reversals from anon, authenticated;

-- How a refund amount splits: HST first in proportion, then each store's share in proportion
-- (price minus commission), the rest is commission. Shared by record_refund and the app,
-- so the amount reversed from a store always equals what the ledger charges it.
create or replace function public.refund_split(p_order_id uuid, p_amount_cents int)
returns table (vendor_order_id uuid, organization_id uuid, vendor_cents int, stripe_transfer_id text, reversible_cents int)
language plpgsql stable security definer set search_path = public as $$
declare
  o record;
  v_payment record;
  v_left int;
  v_tax_part int;
  v record;
  v_part int;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then raise exception 'order_not_found'; end if;
  select * into v_payment from payments where order_id = p_order_id and status = 'succeeded' order by created_at limit 1;
  if v_payment.id is null then raise exception 'no_payment'; end if;
  v_left := p_amount_cents;
  if o.tax_cents > 0 then
    v_tax_part := least(v_left, round(p_amount_cents::numeric * o.tax_cents / v_payment.amount_cents)::int);
    v_left := v_left - greatest(v_tax_part, 0);
  end if;
  for v in
    select vo.id, vo.organization_id, vo.commission_cents, sum(oi.line_subtotal_cents) as gross
    from vendor_orders vo join order_items oi on oi.vendor_order_id = vo.id
    where vo.order_id = p_order_id group by vo.id, vo.organization_id, vo.commission_cents
    order by vo.id
  loop
    v_part := greatest(least(v_left, round(p_amount_cents::numeric * (v.gross - v.commission_cents) / v_payment.amount_cents)::int), 0);
    v_left := v_left - v_part;
    vendor_order_id := v.id;
    organization_id := v.organization_id;
    vendor_cents := v_part;
    select s.stripe_transfer_id, (s.net_payout_cents - coalesce((select sum(tr.amount_cents) from transfer_reversals tr where tr.vendor_order_id = v.id), 0))::int
      into stripe_transfer_id, reversible_cents
    from vendor_settlements s where s.vendor_order_id = v.id and s.status = 'paid';
    return next;
  end loop;
end $$;

-- Staff refund. Before payout (default) it is refused once any store is paid, as before.
-- With p_after_payout the refund is recorded anyway; the app reverses each paid store's share
-- with record_transfer_reversal.
drop function if exists public.record_refund(uuid, int, text, text, uuid, boolean);
create function public.record_refund(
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
  if not exists (select 1 from staff_roles where profile_id = p_approver and role in ('finance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  select * into v_payment from payments where order_id = p_order_id and status = 'succeeded' order by created_at limit 1;
  if v_payment.id is null then raise exception 'no_payment'; end if;
  if not p_after_payout and exists (select 1 from vendor_settlements s join vendor_orders vo on vo.id = s.vendor_order_id where vo.order_id = p_order_id)
    then raise exception 'vendor_already_paid'; end if;
  select coalesce(sum(amount_cents), 0) into v_refunded from refunds where payment_id = v_payment.id and status = 'succeeded';
  if p_amount_cents < 1 or v_refunded + p_amount_cents > v_payment.amount_cents then raise exception 'invalid_amount'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;

  insert into refunds (payment_id, amount_cents, reason, stripe_refund_id, status, approved_by)
  values (v_payment.id, p_amount_cents, p_reason, p_stripe_refund_id, 'succeeded', p_approver) returning id into v_refund;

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

-- Records one Stripe transfer reversal for a refund (idempotent on the reversal id).
-- The amount may not exceed what is left of the store's transfer, nor the store's share
-- of that refund.
create or replace function public.record_transfer_reversal(
  p_refund_id uuid, p_vendor_order_id uuid, p_stripe_reversal_id text, p_amount_cents int, p_is_sandbox boolean
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v record;
  r record;
  v_share int;
  v_tx uuid;
begin
  if exists (select 1 from transfer_reversals where stripe_reversal_id = p_stripe_reversal_id) then return false; end if;
  select vo.id, vo.organization_id, vo.order_id, o.order_number, s.net_payout_cents into v
  from vendor_orders vo join orders o on o.id = vo.order_id
  left join vendor_settlements s on s.vendor_order_id = vo.id and s.status = 'paid'
  where vo.id = p_vendor_order_id;
  if v.id is null then raise exception 'vendor_order_not_found'; end if;
  if v.net_payout_cents is null then raise exception 'vendor_not_paid'; end if;
  select rf.* into r from refunds rf join payments p on p.id = rf.payment_id where rf.id = p_refund_id and p.order_id = v.order_id;
  if r.id is null then raise exception 'refund_not_found'; end if;
  -- the store's share is what record_refund debited from its payable for this refund
  select coalesce(sum(e.debit_cents), 0)::int into v_share
  from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
  where t.source_type = 'refund' and t.source_id = p_refund_id::text and e.account_code = '2000' and e.organization_id = v.organization_id;
  if p_amount_cents < 1 or p_amount_cents > v_share then raise exception 'invalid_amount'; end if;
  if p_amount_cents + coalesce((select sum(amount_cents) from transfer_reversals where vendor_order_id = p_vendor_order_id), 0) > v.net_payout_cents
    then raise exception 'exceeds_transfer'; end if;

  insert into transfer_reversals (vendor_order_id, refund_id, stripe_reversal_id, amount_cents, is_sandbox)
  values (p_vendor_order_id, p_refund_id, p_stripe_reversal_id, p_amount_cents, p_is_sandbox);
  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Payout reversed for refund on order ' || v.order_number, 'transfer_reversal', p_stripe_reversal_id, p_is_sandbox)
  returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '1000', p_amount_cents);
  insert into ledger_entries (transaction_id, account_code, organization_id, credit_cents) values (v_tx, '2000', v.organization_id, p_amount_cents);
  return true;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.refund_split(uuid, int)',
    'public.record_refund(uuid, int, text, text, uuid, boolean, boolean)',
    'public.record_transfer_reversal(uuid, uuid, text, int, boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
