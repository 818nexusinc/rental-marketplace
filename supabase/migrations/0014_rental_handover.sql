-- 0014_rental_handover.sql
-- After checkout: deposit card hold at pick-up, release at return, then the vendor's share is
-- transferred (separate charges and transfers). Vendors drive the steps from /sell/orders; the
-- server checks membership, talks to Stripe, then records results with these service-role
-- functions. Capturing a deposit is not here: it needs staff approval and inspection evidence.

alter table public.orders
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_payment_method_id text,
  add column if not exists stripe_charge_id text;

alter table public.vendor_settlements add column if not exists vendor_order_id uuid unique references public.vendor_orders (id);
alter table public.vendor_settlements add column if not exists is_sandbox boolean not null default false;

create policy deposits_read on public.deposits for select
  using (exists (select 1 from public.vendor_orders vo join public.orders o on o.id = vo.order_id
                 where vo.id = vendor_order_id and (app.is_org_member(vo.organization_id) or o.customer_profile_id = auth.uid()
                                                    or app.has_staff_role('{support,finance,admin,super_admin}'))));

create or replace function public.record_payment_details(p_order_id uuid, p_customer text, p_payment_method text, p_charge text)
returns void language sql security definer set search_path = public as $$
  update orders set stripe_customer_id = coalesce(stripe_customer_id, p_customer),
                    stripe_payment_method_id = coalesce(stripe_payment_method_id, p_payment_method),
                    stripe_charge_id = coalesce(stripe_charge_id, p_charge)
  where id = p_order_id;
$$;

-- Rental lifecycle steps a vendor may take. Anything else goes through support.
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
       or (v_from = 'returned' and p_to = 'completed')
       or (v_from in ('active', 'returned') and p_to = 'disputed')) then
    raise exception 'invalid_transition' using detail = format('%s -> %s', v_from, p_to);
  end if;
  update rental_bookings set status = p_to, returned_at = case when p_to = 'returned' then now() else returned_at end
  where id = p_booking_id;
  insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_profile_id, note)
  values ('rental_booking', p_booking_id, v_from::text, p_to::text, p_actor, p_note);

  -- The order follows its bookings.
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

create or replace function public.record_deposit_result(
  p_deposit_id uuid, p_payment_intent text, p_status text, p_expires_at timestamptz default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('authorized', 'released', 'failed') then raise exception 'invalid_deposit_status'; end if;
  update deposits set
    stripe_payment_intent_id = coalesce(p_payment_intent, stripe_payment_intent_id),
    status = p_status,
    authorization_expires_at = case when p_status = 'authorized' then p_expires_at else authorization_expires_at end
  where id = p_deposit_id and status not in ('captured', 'partially_captured');
  if not found then raise exception 'deposit_not_updatable'; end if;
end $$;

-- Records the transfer of the vendor's share once, with its ledger posting and settlement row.
create or replace function public.record_vendor_transfer(p_vendor_order_id uuid, p_transfer_id text, p_amount_cents int, p_is_sandbox boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v record;
  v_tx uuid;
begin
  select vo.organization_id, vo.commission_cents, o.order_number, sum(oi.line_subtotal_cents) as gross
    into v
  from vendor_orders vo join orders o on o.id = vo.order_id join order_items oi on oi.vendor_order_id = vo.id
  where vo.id = p_vendor_order_id group by vo.organization_id, vo.commission_cents, o.order_number;
  if v.organization_id is null then raise exception 'vendor_order_not_found'; end if;
  if exists (select 1 from vendor_settlements where vendor_order_id = p_vendor_order_id) then return false; end if;
  if p_amount_cents <> v.gross - v.commission_cents then raise exception 'transfer_amount_mismatch'; end if;

  insert into vendor_settlements (organization_id, vendor_order_id, period_start, period_end, gross_cents, commission_cents,
                                  net_payout_cents, stripe_transfer_id, status, is_sandbox)
  values (v.organization_id, p_vendor_order_id, current_date, current_date, v.gross, v.commission_cents, p_amount_cents,
          p_transfer_id, 'paid', p_is_sandbox);

  insert into ledger_transactions (description, source_type, source_id, is_sandbox)
  values ('Payout for order ' || v.order_number, 'stripe_transfer', p_transfer_id, p_is_sandbox)
  returning id into v_tx;
  insert into ledger_entries (transaction_id, account_code, organization_id, debit_cents) values (v_tx, '2000', v.organization_id, p_amount_cents);
  insert into ledger_entries (transaction_id, account_code, credit_cents) values (v_tx, '1000', p_amount_cents);
  return true;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.record_payment_details(uuid, text, text, text)',
    'public.advance_rental_booking(uuid, public.rental_status, uuid, text)',
    'public.record_deposit_result(uuid, text, text, timestamptz)',
    'public.record_vendor_transfer(uuid, text, int, boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
