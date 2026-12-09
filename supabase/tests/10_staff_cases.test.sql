-- Staff: deposit capture with evidence, payout including the capture, refunds before payout.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0f1', 'staff@example.test');
insert into public.staff_roles (profile_id, role) values ('00000000-0000-0000-0000-00000000c0f1', 'finance');

set role service_role;
do $$
declare
  v_code text := (select p.share_code from products p where p.title = 'Canopy tent');
  v_staff uuid := '00000000-0000-0000-0000-00000000c0f1';
  v_vendor uuid := '00000000-0000-0000-0000-00000000c0d1';
  r record; v_booking uuid; v_vo uuid; v_dep uuid;
begin
  -- Disputed return with a held deposit
  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-11-01', '2030-11-03', 1, '{}', 10000, 10000, 1000, 0, true);
  perform public.confirm_rental_payment(r.order_id, 'pi_test_5', 10000, true);
  select rb.id, vo.id into v_booking, v_vo from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = r.order_id;
  select id into v_dep from deposits where vendor_order_id = v_vo;
  perform public.record_deposit_result(v_dep, 'pi_dep_5', 'authorized', now() + interval '7 days');
  perform public.advance_rental_booking(v_booking, 'active', v_vendor);
  perform public.advance_rental_booking(v_booking, 'returned', v_vendor);
  perform public.advance_rental_booking(v_booking, 'disputed', v_vendor, 'torn canopy');

  begin
    perform public.record_deposit_capture(v_dep, 4000, v_vendor, 'torn', true);
    assert false, 'vendors cannot approve captures';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.record_deposit_capture(v_dep, 4000, v_staff, ' ', true);
    assert false, 'findings required';
  exception when others then assert sqlerrm = 'findings_required', sqlerrm;
  end;
  begin
    perform public.record_deposit_capture(v_dep, 20000, v_staff, 'torn', true);
    assert false, 'cannot capture more than held';
  exception when others then assert sqlerrm = 'invalid_amount', sqlerrm;
  end;
  perform public.record_deposit_capture(v_dep, 4000, v_staff, '40 cm tear in canopy, photos reviewed', true);
  assert (select status from deposits where id = v_dep) = 'partially_captured', 'partial capture';
  assert (select capture_evidence_inspection_id is not null from deposits where id = v_dep), 'evidence linked';
  assert public.vendor_amount_due(v_vo) = 13000, 'vendor owed rental share + damages';
  begin
    perform public.record_vendor_transfer(v_vo, 'tr_test_5', 9000, true);
    assert false, 'must include damages';
  exception when others then assert sqlerrm = 'transfer_amount_mismatch', sqlerrm;
  end;
  assert public.record_vendor_transfer(v_vo, 'tr_test_5', 13000, true), 'paid';
  perform public.advance_rental_booking(v_booking, 'completed', v_staff);
  assert (select status from orders where id = r.order_id) = 'completed', 'closed';
  begin
    perform public.record_refund(r.order_id, 1000, 'goodwill', 're_x', v_staff, true);
    assert false, 'no refund after payout';
  exception when others then assert sqlerrm = 'vendor_already_paid', sqlerrm;
  end;

  -- Refunds before pick-up
  select * into r from public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-12-01', '2030-12-03', 1, '{}', 10000, 0, 1000, 0, true);
  perform public.confirm_rental_payment(r.order_id, 'pi_test_6', 10000, true);
  select vo.id into v_vo from vendor_orders vo where vo.order_id = r.order_id;
  begin
    -- The customer can't approve their own refund (store owners can since 0045; see test 40).
    perform public.record_refund(r.order_id, 3000, 'partial', 're_1', '00000000-0000-0000-0000-00000000c0d3', true);
    assert false, 'customers cannot refund';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  perform public.record_refund(r.order_id, 3000, 'vendor late', 're_1', v_staff, true);
  assert public.vendor_amount_due(v_vo) = 6300, 'vendor share reduced 90%';
  assert (select status from orders where id = r.order_id) = 'confirmed', 'partial keeps order';
  begin
    perform public.record_refund(r.order_id, 8000, 'too much', 're_2', v_staff, true);
    assert false, 'over-refund';
  exception when others then assert sqlerrm = 'invalid_amount', sqlerrm;
  end;
  perform public.record_refund(r.order_id, 7000, 'customer cancelled', 're_2', v_staff, true);
  assert public.vendor_amount_due(v_vo) = 0, 'nothing owed after full refund';
  assert (select status from orders where id = r.order_id) = 'cancelled', 'cancelled';
  -- Dates are free again
  perform public.create_rental_order('00000000-0000-0000-0000-00000000c0d3', v_code, '2030-12-01', '2030-12-03', 1, '{}', 10000, 0, 1000, 0, true);
end $$;
reset role;

\echo 'staff case invariants passed'
