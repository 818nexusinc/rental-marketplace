-- Scheduled housekeeping: the time-based clean-ups that pages used to do only when someone opened
-- them, plus rental reminders. Called by the app's scheduled job with the service role.

-- Unpaid orders whose checkout should be over (Stripe sessions last 30 minutes; holds 35).
-- Requests are left out: they have their own 24-hour windows (expire_booking_requests).
-- The app asks Stripe about each one that has a session before cancelling, so a late payment
-- is confirmed rather than cancelled.
create or replace function public.stale_unpaid_orders(p_min_age_minutes int default 60, p_limit int default 50)
returns table (order_id uuid, checkout_session_id text)
language sql stable security definer set search_path = public as $$
  select o.id, o.stripe_checkout_session_id
  from orders o
  where o.status = 'pending_payment'
    and o.created_at <= now() - make_interval(mins => greatest(p_min_age_minutes, 40))
    and not exists (
      select 1 from vendor_orders vo join order_items oi on oi.vendor_order_id = vo.id
      where vo.order_id = o.id and (oi.price_snapshot ->> 'request')::boolean is true)
    and not exists (
      select 1 from vendor_orders vo join order_items oi on oi.vendor_order_id = vo.id
      join reservations r on r.order_item_id = oi.id
      where vo.order_id = o.id and r.status = 'held' and r.hold_expires_at > now())
  order by o.created_at
  limit least(greatest(p_limit, 1), 200);
$$;

-- Giveaway claims nobody picked up: give the item back to the pool after p_days.
-- Returns the released orders so the app can tell both sides.
create or replace function public.expire_giveaway_claims(p_days int default 14)
returns table (order_id uuid)
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if p_days < 3 then raise exception 'too_short'; end if;
  for v in
    select sf.id as fulfilment_id, vo.order_id
    from sale_fulfilments sf
    join order_items oi on oi.id = sf.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id
    join orders o on o.id = vo.order_id
    where sf.status = 'confirmed' and oi.line_subtotal_cents = 0 and o.status = 'confirmed'
      and (oi.price_snapshot ->> 'kind') = 'giveaway'
      and sf.created_at <= now() - make_interval(days => p_days)
    for update of sf skip locked
  loop
    -- Cancelling the order cancels the claim and frees the unit (orders_cancel_sales trigger).
    update orders set status = 'cancelled' where id = v.order_id and status = 'confirmed';
    if found then
      insert into order_status_history (subject_type, subject_id, from_status, to_status, actor_kind, note)
      values ('order', v.order_id, 'confirmed', 'cancelled', 'system', format('giveaway not picked up within %s days', p_days));
      order_id := v.order_id;
      return next;
    end if;
  end loop;
end $$;

-- Rentals to remind about: pick-ups and returns due today or tomorrow (Atlantic time).
-- Emails are deduplicated per order and kind, so running this more than once is harmless.
create or replace function public.rental_reminders_due(p_timezone text default 'America/Moncton')
returns table (order_id uuid, booking_id uuid, kind text, due_on date)
language sql stable security definer set search_path = public as $$
  with today as (select (now() at time zone p_timezone)::date as d)
  select vo.order_id, rb.id, 'pickup', (rb.starts_at at time zone p_timezone)::date
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
  join vendor_orders vo on vo.id = oi.vendor_order_id join orders o on o.id = vo.order_id, today
  where rb.status = 'confirmed' and o.status in ('confirmed', 'partially_fulfilled')
    and (rb.starts_at at time zone p_timezone)::date between today.d and today.d + 1
  union all
  select vo.order_id, rb.id, 'return', (rb.ends_at at time zone p_timezone)::date
  from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
  join vendor_orders vo on vo.id = oi.vendor_order_id, today
  where rb.status = 'active'
    and (rb.ends_at at time zone p_timezone)::date between today.d and today.d + 1;
$$;

-- One row per run, for staff to see that the job is alive and what it did.
create table public.housekeeping_runs (
  id bigint generated always as identity primary key,
  job text not null check (job in ('housekeeping', 'reminders')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result jsonb not null default '{}',
  error text
);
create index housekeeping_runs_job_idx on public.housekeeping_runs (job, started_at desc);
alter table public.housekeeping_runs enable row level security;
create policy housekeeping_runs_staff_read on public.housekeeping_runs for select
  using (app.has_staff_role('{support,admin,super_admin}'));
grant select on public.housekeeping_runs to authenticated;
grant select, insert, update on public.housekeeping_runs to service_role;

revoke execute on function public.stale_unpaid_orders(int, int) from public, anon, authenticated;
revoke execute on function public.expire_giveaway_claims(int) from public, anon, authenticated;
revoke execute on function public.rental_reminders_due(text) from public, anon, authenticated;
grant execute on function public.stale_unpaid_orders(int, int) to service_role;
grant execute on function public.expire_giveaway_claims(int) to service_role;
grant execute on function public.rental_reminders_due(text) to service_role;

-- Lapsed holds that never became an order line. Holds that belong to an order are left for
-- cancel_unpaid_order / expire_booking_requests, which need to see them as 'held'.
create or replace function public.release_expired_holds() returns int
language sql security definer set search_path = public as $$
  with released as (
    update reservations set status = 'expired'
    where status = 'held' and order_item_id is null and hold_expires_at is not null and hold_expires_at <= now()
    returning 1
  ) select count(*)::int from released;
$$;
revoke execute on function public.release_expired_holds() from public, anon, authenticated;
grant execute on function public.release_expired_holds() to service_role;
