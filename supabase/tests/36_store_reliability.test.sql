-- Store reliability: public counts. moncton-tents approved and declined a request earlier
-- (test 15); here it also cancels one paid booking itself. Unknown stores return nothing.
\set ON_ERROR_STOP on

set role service_role;
do $$
declare
  v_code text := (select p.share_code from products p join organizations o on o.id = p.organization_id
                  where o.handle = 'moncton-tents' and p.title = 'Kayak' limit 1);
  v_today date := (now() at time zone 'America/Moncton')::date;
  a record;
begin
  select * into a from public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, v_today + 40, v_today + 41, 1,
    '{}', 5000, 0, 500, 0, true);
  perform public.confirm_rental_payment(a.order_id, 'pi_rel_a', 5000, true);
  perform public.cancel_paid_order(a.order_id, 'vendor', '00000000-0000-0000-0000-00000000c0d1', 5000, 're_rel_a', 'flooded', true);
end $$;
reset role;

set role anon;
do $$
declare r record;
begin
  select * into r from public.store_reliability('moncton-tents');
  assert r.requests_answered >= 2 and r.requests_answered <= r.requests_received, format('requests %s', r);
  assert r.median_answer_minutes is not null and r.median_answer_minutes >= 0, format('median %s', r);
  assert r.store_cancellations >= 1 and r.store_cancellations <= r.confirmed_orders, format('cancellations %s', r);
  assert (select count(*) from public.store_reliability('no-such-store')) = 0, 'unknown store';
  assert (select count(*) from public.store_reliability(null, 'nope')) = 0, 'unknown listing';
end $$;
reset role;

\echo 'store reliability invariants passed'
