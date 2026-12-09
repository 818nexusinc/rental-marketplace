-- Booking requests: request holds dates, vendor approves or declines, payment only after approval.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
create temp table req_co (k text primary key, v text);
grant all on req_co to authenticated, service_role;
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Big canoe', '', 'good', null, null,
    array[v_org || '/canoe.webp'], '{"daily_rate_cents": 5000, "booking_mode": "request"}', null, 1, true);
  insert into req_co values ('code', r.share_code);
end $$;
reset role;

set role service_role;
do $$
declare
  v_code text := (select v from req_co where k = 'code');
  a record; b record; c record; v_booking uuid;
begin
  begin
    perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, '2031-05-01', '2031-05-03', 1, '{}', 10000, 0, 1000, 0, true);
    assert false, 'instant booking refused on a request listing';
  exception when others then assert sqlerrm = 'request_only', sqlerrm;
  end;

  -- A requests: booking 'requested', dates held 24 h.
  select * into a from public.create_rental_order('00000000-0000-0000-0000-00000000c0d2', v_code, '2031-05-01', '2031-05-03', 1,
    '{"request": true}', 10000, 0, 1000, 0, true, 35, 0, null, true);
  select rb.id into v_booking from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = a.order_id;
  assert (select status from rental_bookings where id = v_booking) = 'requested', 'requested';
  assert (select hold_expires_at > now() + interval '23 hours' from reservations r join rental_bookings rb on rb.order_item_id = r.order_item_id where rb.id = v_booking), '24 h hold';
  begin
    perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2031-05-02', '2031-05-04', 1,
      '{"request": true}', 10000, 0, 1000, 0, true, 35, 0, null, true);
    assert false, 'dates held by the request';
  exception when others then assert sqlerrm = 'insufficient_inventory', sqlerrm;
  end;

  -- Paying before approval is refused.
  begin
    perform public.confirm_rental_payment(a.order_id, 'pi_req_early', 10000, true);
    assert false, 'unapproved payment';
  exception when others then assert sqlerrm = 'request_not_approved', sqlerrm;
  end;

  -- Approve, then pay.
  assert public.respond_booking_request(v_booking, '00000000-0000-0000-0000-00000000c0d1', true) = 'approved', 'approved';
  assert (select status from rental_bookings where id = v_booking) = 'pending_payment', 'awaiting payment';
  begin
    perform public.respond_booking_request(v_booking, '00000000-0000-0000-0000-00000000c0d1', false);
    assert false, 'answer twice';
  exception when others then assert sqlerrm = 'invalid_transition', sqlerrm;
  end;
  assert public.confirm_rental_payment(a.order_id, 'pi_req_1', 10000, true) = 'confirmed', 'paid';
  assert (select status from rental_bookings where id = v_booking) = 'confirmed', 'booking confirmed';

  -- B requests other dates; the vendor declines and the dates are free again.
  select * into b from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2031-06-01', '2031-06-02', 1,
    '{"request": true}', 5000, 0, 500, 0, true, 35, 0, null, true);
  select rb.id into v_booking from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = b.order_id;
  assert public.respond_booking_request(v_booking, '00000000-0000-0000-0000-00000000c0d1', false, 'away that week') = 'declined', 'declined';
  assert (select status from orders where id = b.order_id) = 'cancelled', 'order cancelled';
  select * into c from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2031-06-01', '2031-06-02', 1,
    '{"request": true}', 5000, 0, 500, 0, true, 35, 0, null, true);

  -- C is never answered: after 24 h it expires and frees the dates.
  update reservations r set hold_expires_at = now() - interval '1 minute'
  from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id
  where r.order_item_id = oi.id and vo.order_id = c.order_id;
  assert public.expire_booking_requests() >= 1, 'expired one';
  assert (select status from orders where id = c.order_id) = 'cancelled', 'stale request cancelled';
  select rb.id into v_booking from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = c.order_id;
  assert (select status from rental_bookings where id = v_booking) = 'cancelled', 'booking cancelled';
end $$;
reset role;

\echo 'booking request invariants passed'
