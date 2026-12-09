-- Inspection photos: one inspection per booking and stage, right stage only, append-only.
\set ON_ERROR_STOP on

set role service_role;
do $$
declare
  v_booking uuid;
  v_status public.rental_status;
  i1 uuid; i2 uuid;
  h text := repeat('a', 64);
begin
  select rb.id, rb.status into v_booking, v_status from rental_bookings rb where rb.status = 'confirmed' limit 1;
  assert v_booking is not null, 'a confirmed booking from earlier tests';

  i1 := public.add_inspection_photo(v_booking, 'customer_receipt', '00000000-0000-0000-0000-00000000c0d1',
    v_booking || '/customer_receipt/' || gen_random_uuid() || '.webp', h);
  i2 := public.add_inspection_photo(v_booking, 'customer_receipt', '00000000-0000-0000-0000-00000000c0d1',
    v_booking || '/customer_receipt/' || gen_random_uuid() || '.jpg', h);
  assert i1 = i2, 'same inspection for the same stage';
  assert (select count(*) from inspection_photos where inspection_id = i1) = 2, 'two photos';

  begin
    perform public.add_inspection_photo(v_booking, 'return', null, v_booking || '/return/' || gen_random_uuid() || '.webp', h);
    assert false, 'return photos before pick-up';
  exception when others then assert sqlerrm = 'wrong_stage', sqlerrm;
  end;
  begin
    perform public.add_inspection_photo(v_booking, 'customer_receipt', null, 'other/customer_receipt/x.webp', h);
    assert false, 'path outside the booking folder';
  exception when others then assert sqlerrm = 'invalid_path', sqlerrm;
  end;
  begin
    perform public.add_inspection_photo(v_booking, 'customer_receipt', null, v_booking || '/customer_receipt/' || gen_random_uuid() || '.webp', 'nothex');
    assert false, 'bad hash';
  exception when others then assert sqlerrm = 'invalid_hash', sqlerrm;
  end;
  begin
    delete from inspection_photos where inspection_id = i1;
    assert false, 'evidence is append-only';
  exception when others then assert sqlerrm = 'inspection_photos_append_only', sqlerrm;
  end;
end $$;
reset role;

set role authenticated;
do $$ begin
  perform public.add_inspection_photo(gen_random_uuid(), 'return', null, 'x', 'y');
  assert false, 'no direct access';
exception when insufficient_privilege then null;
end $$;
reset role;

do $$ begin
  assert exists (select 1 from storage.buckets where id = 'inspection-photos' and not public), 'private bucket';
end $$;

\echo 'inspection photo invariants passed'
