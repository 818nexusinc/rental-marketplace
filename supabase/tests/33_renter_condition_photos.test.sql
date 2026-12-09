-- Renter condition photos: only the order's customer adds them, each side is labelled and has its own limit.
\set ON_ERROR_STOP on

set role service_role;
do $$
declare
  v_booking uuid;
  v_customer uuid;
  v_inspection uuid;
  h text := repeat('b', 64);
begin
  select rb.id, o.customer_profile_id into v_booking, v_customer
    from rental_bookings rb join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id join orders o on o.id = vo.order_id
   where rb.status in ('confirmed', 'active') limit 1;
  assert v_booking is not null, 'a booking waiting for or out on rent from earlier tests';

  v_inspection := public.add_inspection_photo(v_booking, 'customer_receipt', v_customer,
    v_booking || '/customer_receipt/renter-' || gen_random_uuid() || '.webp', h, 'renter');
  assert (select taken_by from inspection_photos where inspection_id = v_inspection and sha256 = h) = 'renter', 'labelled as the renter''s';

  begin
    perform public.add_inspection_photo(v_booking, 'customer_receipt', '00000000-0000-0000-0000-00000000dead',
      v_booking || '/customer_receipt/renter-' || gen_random_uuid() || '.webp', h, 'renter');
    assert false, 'someone else cannot add renter photos';
  exception when others then assert sqlerrm = 'not_the_renter', sqlerrm;
  end;
  begin
    perform public.add_inspection_photo(v_booking, 'customer_receipt', v_customer,
      v_booking || '/customer_receipt/' || gen_random_uuid() || '.webp', h, 'renter');
    assert false, 'renter photos live under renter- names';
  exception when others then assert sqlerrm = 'invalid_path', sqlerrm;
  end;
  begin
    perform public.add_inspection_photo(v_booking, 'customer_receipt', v_customer,
      v_booking || '/customer_receipt/renter-' || gen_random_uuid() || '.webp', h, 'staff');
    assert false, 'only store or renter';
  exception when others then assert sqlerrm = 'invalid_party', sqlerrm;
  end;

  -- The renter's 12 don't eat into the store's 12.
  for i in 2..12 loop
    perform public.add_inspection_photo(v_booking, 'customer_receipt', v_customer,
      v_booking || '/customer_receipt/renter-' || gen_random_uuid() || '.jpg', h, 'renter');
  end loop;
  begin
    perform public.add_inspection_photo(v_booking, 'customer_receipt', v_customer,
      v_booking || '/customer_receipt/renter-' || gen_random_uuid() || '.jpg', h, 'renter');
    assert false, '13th renter photo';
  exception when others then assert sqlerrm = 'too_many_photos', sqlerrm;
  end;
  if (select count(*) from inspection_photos where inspection_id = v_inspection and taken_by = 'store') < 12 then
    perform public.add_inspection_photo(v_booking, 'customer_receipt', null,
      v_booking || '/customer_receipt/' || gen_random_uuid() || '.webp', h);
  end if;
end $$;
reset role;

set role authenticated;
do $$ begin
  perform public.add_inspection_photo(gen_random_uuid(), 'return', null, 'x', 'y', 'renter');
  assert false, 'no direct access';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'renter condition photo invariants passed'
