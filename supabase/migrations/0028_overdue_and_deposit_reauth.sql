-- Late returns and deposits on long rentals.
-- A card authorization lasts about 7 days, so a deposit held at pick-up lapses on longer rentals
-- (or while staff look into a problem). The scheduled job places a fresh hold before the old one
-- lapses, then releases the old one. Rentals not returned on time get a reminder, then a staff case.

-- Last time a renewal was declined: retried at most once a day, status stays 'authorized'
-- because the old hold still stands (staff can still capture or release it until it lapses).
alter table public.deposits add column if not exists reauthorization_failed_at timestamptz;

-- Staff cases that must be opened once per subject and kind (evidence.kind), however often a job runs.
create unique index if not exists exception_items_open_kind_uidx
  on public.exception_items (related_type, related_id, (evidence ->> 'kind'))
  where status in ('open', 'in_progress') and evidence ? 'kind';

create or replace function public.open_exception_once(
  p_source text, p_kind text, p_severity text, p_title text, p_related_type text, p_related_id text,
  p_action text, p_evidence jsonb default '{}', p_due_at timestamptz default null
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into exception_items (source, severity, title, related_type, related_id, recommended_action, evidence, due_at)
  values (p_source, p_severity, p_title, p_related_type, p_related_id, p_action,
          coalesce(p_evidence, '{}') || jsonb_build_object('kind', p_kind), p_due_at)
  on conflict (related_type, related_id, (evidence ->> 'kind')) where status in ('open', 'in_progress') and evidence ? 'kind'
  do nothing;
  return found;
end $$;

-- Deposits whose hold lapses within p_within_hours while the item is still out or under review.
create or replace function public.deposits_to_reauthorize(p_within_hours int default 36)
returns table (deposit_id uuid, booking_id uuid, payment_intent text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, rb.id, d.stripe_payment_intent_id, d.authorization_expires_at
  from deposits d
  join vendor_orders vo on vo.id = d.vendor_order_id
  join order_items oi on oi.vendor_order_id = vo.id
  join rental_bookings rb on rb.order_item_id = oi.id
  where d.status = 'authorized' and d.stripe_payment_intent_id is not null
    and d.authorization_expires_at is not null
    and d.authorization_expires_at > now()
    and d.authorization_expires_at <= now() + make_interval(hours => least(greatest(p_within_hours, 1), 72))
    and (d.reauthorization_failed_at is null or d.reauthorization_failed_at <= now() - interval '23 hours')
    and rb.status in ('active', 'disputed')
  order by d.authorization_expires_at
  limit 50;
$$;

-- Swap in the new hold, only if the deposit still points at the old one (no race with a release
-- or a capture). The old hold is cancelled by the app afterwards.
create or replace function public.record_deposit_reauthorization(
  p_deposit_id uuid, p_old_payment_intent text, p_new_payment_intent text, p_expires_at timestamptz
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update deposits set stripe_payment_intent_id = p_new_payment_intent, authorization_expires_at = p_expires_at,
    reauthorization_failed_at = null
  where id = p_deposit_id and status = 'authorized' and stripe_payment_intent_id = p_old_payment_intent;
  return found;
end $$;

-- A fresh hold was declined: note it and tell staff while the old hold still stands.
create or replace function public.mark_deposit_reauthorization_needed(p_deposit_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select d.id, d.authorization_expires_at, o.order_number, rb.id as booking_id into v
  from deposits d join vendor_orders vo on vo.id = d.vendor_order_id join orders o on o.id = vo.order_id
  join order_items oi on oi.vendor_order_id = vo.id join rental_bookings rb on rb.order_item_id = oi.id
  where d.id = p_deposit_id and d.status = 'authorized' for update of d;
  if v.id is null then return; end if;
  update deposits set reauthorization_failed_at = now() where id = p_deposit_id;
  perform public.open_exception_once('payments', 'deposit_reauthorization', 'high',
    format('Deposit could not be renewed for order %s', v.order_number), 'rental_booking', v.booking_id::text,
    'The card refused a new deposit hold. Contact the renter; the current hold lapses at the time shown in the evidence.',
    jsonb_build_object('deposit_id', p_deposit_id, 'reason', left(p_reason, 500), 'hold_expires_at', v.authorization_expires_at),
    v.authorization_expires_at);
end $$;

-- Rentals still out after their end date (Atlantic time), with how many days late.
create or replace function public.overdue_rentals(p_timezone text default 'America/Moncton')
returns table (booking_id uuid, order_id uuid, order_number text, due_on date, days_overdue int)
language sql stable security definer set search_path = public as $$
  select rb.id, o.id, o.order_number, (rb.ends_at at time zone p_timezone)::date,
         ((now() at time zone p_timezone)::date - (rb.ends_at at time zone p_timezone)::date)::int
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
  join vendor_orders vo on vo.id = oi.vendor_order_id join orders o on o.id = vo.order_id
  where rb.status = 'active'
    and (rb.ends_at at time zone p_timezone)::date < (now() at time zone p_timezone)::date
  order by rb.ends_at
  limit 200;
$$;

revoke execute on function public.open_exception_once(text, text, text, text, text, text, text, jsonb, timestamptz) from public, anon, authenticated;
revoke execute on function public.deposits_to_reauthorize(int) from public, anon, authenticated;
revoke execute on function public.record_deposit_reauthorization(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.mark_deposit_reauthorization_needed(uuid, text) from public, anon, authenticated;
revoke execute on function public.overdue_rentals(text) from public, anon, authenticated;
grant execute on function public.open_exception_once(text, text, text, text, text, text, text, jsonb, timestamptz) to service_role;
grant execute on function public.deposits_to_reauthorize(int) to service_role;
grant execute on function public.record_deposit_reauthorization(uuid, text, text, timestamptz) to service_role;
grant execute on function public.mark_deposit_reauthorization_needed(uuid, text) to service_role;
grant execute on function public.overdue_rentals(text) to service_role;
