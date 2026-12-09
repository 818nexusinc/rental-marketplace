-- 0038_renter_condition_photos.sql
-- Renters add their own condition photos at pick-up and return, next to the store's. Each photo
-- records which side took it. The database checks that a renter photo comes from the order's
-- customer; store photos keep their app-side team check. Each side gets its own 12-photo limit.

alter table public.inspection_photos
  add column if not exists taken_by text not null default 'store' check (taken_by in ('store', 'renter'));

drop function if exists public.add_inspection_photo(uuid, text, uuid, text, text);

create or replace function public.add_inspection_photo(
  p_booking_id uuid, p_stage text, p_actor uuid, p_storage_path text, p_sha256 text, p_party text default 'store'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_status public.rental_status;
  v_customer uuid;
  v_inspection uuid;
begin
  if p_stage not in ('customer_receipt', 'return') then raise exception 'invalid_stage'; end if;
  if p_party not in ('store', 'renter') then raise exception 'invalid_party'; end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'invalid_hash'; end if;
  if p_storage_path !~ ('^' || p_booking_id::text || '/' || p_stage || '/'
       || case when p_party = 'renter' then 'renter-' else '' end || '[0-9a-f-]{36}\.(webp|jpg|png)$') then
    raise exception 'invalid_path';
  end if;
  select rb.status, o.customer_profile_id into v_status, v_customer
    from rental_bookings rb
    join order_items oi on oi.id = rb.order_item_id
    join vendor_orders vo on vo.id = oi.vendor_order_id
    join orders o on o.id = vo.order_id
   where rb.id = p_booking_id
   for update of rb;
  if v_status is null then raise exception 'booking_not_found'; end if;
  if p_party = 'renter' and (p_actor is null or p_actor <> v_customer) then raise exception 'not_the_renter'; end if;
  -- Pick-up photos while waiting for or just after hand-over; return photos while it is out or just back.
  if (p_stage = 'customer_receipt' and v_status not in ('confirmed', 'active'))
     or (p_stage = 'return' and v_status not in ('active', 'returned', 'disputed')) then
    raise exception 'wrong_stage';
  end if;

  insert into inspections (rental_booking_id, stage, confirmed_by_profile_id, confirmed_at)
  values (p_booking_id, p_stage, p_actor, now())
  on conflict (rental_booking_id, stage) where rental_booking_id is not null and stage in ('customer_receipt', 'return') do nothing;
  select id into v_inspection from inspections where rental_booking_id = p_booking_id and stage = p_stage;
  if (select count(*) from inspection_photos where inspection_id = v_inspection and taken_by = p_party) >= 12 then
    raise exception 'too_many_photos';
  end if;
  insert into inspection_photos (inspection_id, storage_path, sha256, captured_at, uploaded_by, taken_by)
  values (v_inspection, p_storage_path, p_sha256, now(), p_actor, p_party);
  return v_inspection;
end $$;

revoke execute on function public.add_inspection_photo(uuid, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.add_inspection_photo(uuid, text, uuid, text, text, text) to service_role;
