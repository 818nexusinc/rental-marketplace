-- Late returns and deposit renewals on long rentals.
\set ON_ERROR_STOP on

-- Borrow a rental with a deposit from earlier tests and put it in the state we need.
create temp table od as
  select d.id as deposit_id, rb.id as booking_id, d.status as d_status, d.stripe_payment_intent_id as d_pi,
         d.authorization_expires_at as d_exp, rb.status as b_status, rb.starts_at, rb.ends_at
  from deposits d join vendor_orders vo on vo.id = d.vendor_order_id join order_items oi on oi.vendor_order_id = vo.id
  join rental_bookings rb on rb.order_item_id = oi.id
  where d.status not in ('captured', 'partially_captured') limit 1;
grant select on od to service_role;
do $$ begin assert (select count(*) from od) = 1, 'need a rental with a deposit from earlier tests'; end $$;

update deposits set status = 'authorized', stripe_payment_intent_id = 'pi_hk_old', authorization_expires_at = now() + interval '10 hours'
where id = (select deposit_id from od);
update rental_bookings set status = 'active', starts_at = now() - interval '8 days', ends_at = now() - interval '3 days'
where id = (select booking_id from od);

do $$ begin
  assert not has_function_privilege('authenticated', 'public.deposits_to_reauthorize(int)', 'execute'), 'server-only';
  assert not has_function_privilege('anon', 'public.overdue_rentals(text)', 'execute'), 'server-only';
  assert not has_function_privilege('authenticated', 'public.open_exception_once(text, text, text, text, text, text, text, jsonb, timestamptz)', 'execute'), 'server-only';
end $$;

set role service_role;
do $$
declare v_dep uuid := (select deposit_id from od); v_booking uuid := (select booking_id from od); r record;
begin
  -- Renewal due.
  select * into r from public.deposits_to_reauthorize(36) where deposit_id = v_dep;
  assert r.booking_id = v_booking and r.payment_intent = 'pi_hk_old', 'deposit listed for renewal';
  assert not exists (select 1 from public.deposits_to_reauthorize(5) where deposit_id = v_dep), 'not yet within 5 hours';

  -- Declined renewal: case opened once, no retry within the day, hold still usable.
  perform public.mark_deposit_reauthorization_needed(v_dep, 'card_declined');
  perform public.mark_deposit_reauthorization_needed(v_dep, 'card_declined');
  assert (select count(*) from exception_items where related_id = v_booking::text and evidence ->> 'kind' = 'deposit_reauthorization') = 1, 'one case';
  assert (select status from deposits where id = v_dep) = 'authorized', 'old hold still stands';
  assert not exists (select 1 from public.deposits_to_reauthorize(36) where deposit_id = v_dep), 'no retry within a day';

  -- A renewal that lost a race does nothing; the right one swaps the hold and clears the failure.
  assert not public.record_deposit_reauthorization(v_dep, 'pi_someone_else', 'pi_hk_new', now() + interval '7 days'), 'stale swap refused';
  assert public.record_deposit_reauthorization(v_dep, 'pi_hk_old', 'pi_hk_new', now() + interval '7 days'), 'swapped';
  assert (select stripe_payment_intent_id from deposits where id = v_dep) = 'pi_hk_new', 'new hold recorded';
  assert (select reauthorization_failed_at from deposits where id = v_dep) is null, 'failure cleared';
  assert not exists (select 1 from public.deposits_to_reauthorize(36) where deposit_id = v_dep), 'fresh hold not due';

  -- Overdue: three days late.
  select * into r from public.overdue_rentals() where booking_id = v_booking;
  assert r.days_overdue = 3, 'three days late: ' || coalesce(r.days_overdue::text, 'not listed');

  -- open_exception_once: once per subject and kind while open; again after it is resolved.
  assert public.open_exception_once('rentals', 'overdue_return', 'high', 'Overdue', 'rental_booking', v_booking::text, 'Call'), 'opened';
  assert not public.open_exception_once('rentals', 'overdue_return', 'high', 'Overdue', 'rental_booking', v_booking::text, 'Call'), 'not twice';
  assert public.open_exception_once('rentals', 'other_kind', 'low', 'Other', 'rental_booking', v_booking::text, 'x'), 'other kind is separate';
end $$;
reset role;

update exception_items set status = 'resolved', resolved_at = now()
where related_id = (select booking_id::text from od) and evidence ->> 'kind' = 'overdue_return';
set role service_role;
do $$ begin
  assert public.open_exception_once('rentals', 'overdue_return', 'high', 'Overdue', 'rental_booking', (select booking_id::text from od), 'Call'),
    'can open again after resolving';
end $$;
reset role;

update rental_bookings set status = 'returned' where id = (select booking_id from od);
set role service_role;
do $$ begin
  assert not exists (select 1 from public.overdue_rentals() where booking_id = (select booking_id from od)), 'returned is not overdue';
  assert not exists (select 1 from public.deposits_to_reauthorize(72) where deposit_id = (select deposit_id from od)), 'returned: no renewal';
end $$;
reset role;

-- Put the borrowed rows back.
update deposits d set status = od.d_status, stripe_payment_intent_id = od.d_pi, authorization_expires_at = od.d_exp, reauthorization_failed_at = null
from od where d.id = od.deposit_id;
update rental_bookings rb set status = od.b_status, starts_at = od.starts_at, ends_at = od.ends_at from od where rb.id = od.booking_id;

select 'overdue and deposit invariants passed';
