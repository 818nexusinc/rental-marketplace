-- 0015_staff_cases.sql
-- Staff resolution of rental problems and refunds. The server checks the staff role, talks to
-- Stripe, then records the result with these service-role functions; each posts to the ledger.

-- A disputed booking is closed by staff once the case is settled.
create or replace function public.advance_rental_booking(p_booking_id uuid, p_to public.rental_status, p_actor uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_from public.rental_status;
  v_order uuid;
begin
  select rb.status, vo.order_id into v_from, v_order
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
  where rb.id = p_booking_id for update of rb;
  if v_from is null then raise exception 'booking_not_found'; end if;
  if not ((v_from = 'confirmed' and p_to = 'active')
       or (v_from = 'active' and p_to = 'returned')
       or (v_from in ('returned', 'disputed') and p_to = 'completed')
       or (v_from in ('active', 'returned') and p_to = 'disputed')) then
    raise exception 'invalid_transition' using detail = format('%s -> %s', v_from, p_to);
  end if;
  update rental_bookings set status = p_to, returned_at = case when p_to = 'returned' then now() else returned_at end
  where id = p_booking_id;
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
  values ('rental_booking', p_booking_id, v_from::text, p_to::text, p_actor, p_note);

  if p_to = 'active' then
    update orders set status = 'partially_fulfilled' where id = v_order and status = 'confirmed';
  elsif p_to = 'completed' and not exists (
      select 1 from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
      where vo.order_id = v_order and rb.status not in ('completed', 'cancelled')) then
    update orders set status = 'completed' where id = v_order;
    update reservations r set status = 'fulfilled'
    from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
    where r.order_item_id = oi.id and vo.order_id = v_order and r.status = 'confirmed';
    insert into order_status_history (subject_type, subject_id, to_status, actor_profile_id) values ('order', v_order, 'completed', p_actor);
  end if;
end $$;

-- Deposit capture for damage: needs a staff approver and an inspection record (constraint
-- capture_needs_approval). The captured amount is owed to the vendor in full.
create or replace function public.record_deposit_capture(
  p_deposit_id uuid, p_amount_cents int, p_approver uuid, p_findings text, p_is_sandbox boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  d record;
  v_inspection uuid;
  v_tx uuid;
begin
  select dp.*, vo.organization_id, o.order_number, (select rb.id from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
          where oi.vendor_order_id = vo.id limit 1) as booking_id
    into d
  from deposits dp join vendor_orders vo on vo.id = dp.vendor_order_id join orders o on o.id = vo.order_id
  where dp.id = p_deposit_id for update of dp;
  if d.id is null then raise exception 'deposit_not_found'; end if;
  if d.status <> 'authorized' then raise exception 'deposit_not_held'; end if;
  if p_amount_cents < 1 or p_amount_cents > d.amount_cents then raise exception 'invalid_amount'; end if;
  if not exists (select 1 from staff_roles where profile_id = p_approver and role in ('claims_reviewer', 'finance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  if coalesce(trim(p_findings), '') = '' then raise exception 'findings_required'; end if;

  insert into inspections (rental_booking_id, stage, condition_notes, confirmed_by_profile_id, confirmed_at)
  values (d.booking_id, 'damage', p_findings, p_approver, now()) returning id into v_inspection;

  update deposits set captured_cents = p_amount_cents, capture_approved_by = p_approver,
    capture_evidence_inspection_id = v_inspection,
    status = case when p_amount_cents = d.amount_cents then 'captured' else 'partially_captured' end
  where id = p_deposit_id;

  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Deposit captured for order ' || d.order_number, 'deposit_capture', p_deposit_id::text, p_is_sandbox)
  returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '1000', p_amount_cents);
  insert into ledger_entries (transaction_id, account_code, organization_id, credit_cents) values (v_tx, '2000', d.organization_id, p_amount_cents);
  return v_inspection;
end $$;

-- The vendor transfer now includes any deposit captured for damage.
create or replace function public.record_vendor_transfer(p_vendor_order_id uuid, p_transfer_id text, p_amount_cents int, p_is_sandbox boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v record;
  v_tx uuid;
  v_due int;
begin
  select vo.organization_id, vo.commission_cents, o.order_number, sum(oi.line_subtotal_cents) as gross
    into v
  from vendor_orders vo join orders o on o.id = vo.order_id join order_items oi on oi.vendor_order_id = vo.id
  where vo.id = p_vendor_order_id group by vo.organization_id, vo.commission_cents, o.order_number;
  if v.organization_id is null then raise exception 'vendor_order_not_found'; end if;
  if exists (select 1 from vendor_settlements where vendor_order_id = p_vendor_order_id) then return false; end if;
  v_due := public.vendor_amount_due(p_vendor_order_id);
  if p_amount_cents <> v_due then raise exception 'transfer_amount_mismatch'; end if;

  insert into vendor_settlements (organization_id, vendor_order_id, period_start, period_end, gross_cents, commission_cents,
                                  adjustments_cents, net_payout_cents, stripe_transfer_id, status, is_sandbox)
  values (v.organization_id, p_vendor_order_id, current_date, current_date, v.gross, v.commission_cents,
          p_amount_cents - (v.gross - v.commission_cents), p_amount_cents, p_transfer_id, 'paid', p_is_sandbox);

  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Payout for order ' || v.order_number, 'stripe_transfer', p_transfer_id, p_is_sandbox)
  returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, organization_id, debit_cents) values (v_tx, '2000', v.organization_id, p_amount_cents);
  insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '1000', p_amount_cents);
  return true;
end $$;

-- What the vendor is owed for one vendor order: the balance of its payable from this order's
-- postings (payment, refunds, captured deposits). Read from the ledger, so it can't drift.
create or replace function public.vendor_amount_due(p_vendor_order_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.credit_cents - e.debit_cents), 0)::int
  from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
  join vendor_orders vo on vo.id = p_vendor_order_id and e.organization_id = vo.organization_id
  join orders o on o.id = vo.order_id
  where e.account_code = '2000' and (
       (t.source_type = 'stripe_payment_intent' and t.source_id in (select stripe_payment_intent_id from payments where order_id = o.id))
    or (t.source_type = 'deposit_capture' and t.source_id in (select id::text from deposits where vendor_order_id = vo.id))
    or (t.source_type = 'refund' and t.source_id in (select r.id::text from refunds r join payments p on p.id = r.payment_id where p.order_id = o.id))
  );
$$;

-- Refund before the vendor is paid. The vendor's share and the commission are reduced in
-- proportion; a full refund cancels the order and frees its dates.
create or replace function public.record_refund(
  p_order_id uuid, p_amount_cents int, p_reason text, p_stripe_refund_id text, p_approver uuid, p_is_sandbox boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_payment record;
  v_refunded int;
  v_refund uuid;
  v_tx uuid;
  v record;
  v_vendor_part int;
  v_left int;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if not exists (select 1 from staff_roles where profile_id = p_approver and role in ('finance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  select * into v_payment from payments where order_id = p_order_id and status = 'succeeded' order by created_at limit 1;
  if v_payment.id is null then raise exception 'no_payment'; end if;
  if exists (select 1 from vendor_settlements s join vendor_orders vo on vo.id = s.vendor_order_id where vo.order_id = p_order_id)
    then raise exception 'vendor_already_paid'; end if;
  select coalesce(sum(amount_cents), 0) into v_refunded from refunds where payment_id = v_payment.id and status = 'succeeded';
  if p_amount_cents < 1 or v_refunded + p_amount_cents > v_payment.amount_cents then raise exception 'invalid_amount'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;

  insert into refunds (payment_id, amount_cents, reason, stripe_refund_id, status, approved_by)
  values (v_payment.id, p_amount_cents, p_reason, p_stripe_refund_id, 'succeeded', p_approver) returning id into v_refund;

  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Refund on order ' || o.order_number, 'refund', v_refund::text, p_is_sandbox) returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '1000', p_amount_cents);
  v_left := p_amount_cents;
  for v in
    select vo.organization_id, vo.commission_cents, sum(oi.line_subtotal_cents) as gross
    from vendor_orders vo join order_items oi on oi.vendor_order_id = vo.id
    where vo.order_id = p_order_id group by vo.organization_id, vo.commission_cents
  loop
    v_vendor_part := least(v_left, round(p_amount_cents::numeric * (v.gross - v.commission_cents) / v_payment.amount_cents)::int);
    if v_vendor_part > 0 then
      insert into ledger_entries (transaction_id, account_code, organization_id, debit_cents) values (v_tx, '2000', v.organization_id, v_vendor_part);
      v_left := v_left - v_vendor_part;
    end if;
  end loop;
  if v_left > 0 then
    insert into ledger_entries (transaction_id, account_code, debit_cents) values (v_tx, '4000', v_left);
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

create or replace function public.resolve_exception(p_id uuid, p_staff uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('resolved', 'dismissed', 'in_progress') then raise exception 'invalid_status'; end if;
  if not exists (select 1 from staff_roles where profile_id = p_staff) then raise exception 'not_authorized'; end if;
  update exception_items set status = p_status, assigned_to = coalesce(assigned_to, p_staff),
    resolved_at = case when p_status in ('resolved', 'dismissed') then now() else null end,
    evidence = case when p_note is null then evidence else evidence || jsonb_build_object('resolution_note', p_note) end
  where id = p_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.record_deposit_capture(uuid, int, uuid, text, boolean)',
    'public.vendor_amount_due(uuid)',
    'public.record_refund(uuid, int, text, text, uuid, boolean)',
    'public.resolve_exception(uuid, uuid, text, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
