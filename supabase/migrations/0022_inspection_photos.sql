-- 0022_inspection_photos.sql
-- Condition photos at pick-up and at return (MVP protection pillar). Evidence for deposit
-- decisions: files live in a private bucket written only by the server, each photo keeps its
-- SHA-256 so later changes are detectable, and rows are append-only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('inspection-photos', 'inspection-photos', false, 3145728, '{image/webp,image/jpeg,image/png}')
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
-- No storage policies for this bucket: only the service role (server code) reads and writes it,
-- after checking the person is the store's team, the renter or staff.

-- One inspection per booking and stage; photos are added to it.
create unique index if not exists inspections_booking_stage_key on public.inspections (rental_booking_id, stage)
  where rental_booking_id is not null and stage in ('customer_receipt', 'return');

create or replace function public.add_inspection_photo(
  p_booking_id uuid, p_stage text, p_actor uuid, p_storage_path text, p_sha256 text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_status public.rental_status;
  v_inspection uuid;
begin
  if p_stage not in ('customer_receipt', 'return') then raise exception 'invalid_stage'; end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'invalid_hash'; end if;
  if p_storage_path !~ ('^' || p_booking_id::text || '/' || p_stage || '/[0-9a-f-]{36}\.(webp|jpg|png)$') then raise exception 'invalid_path'; end if;
  select status into v_status from rental_bookings where id = p_booking_id for update;
  if v_status is null then raise exception 'booking_not_found'; end if;
  -- Pick-up photos while waiting for or just after hand-over; return photos while it is out or just back.
  if (p_stage = 'customer_receipt' and v_status not in ('confirmed', 'active'))
     or (p_stage = 'return' and v_status not in ('active', 'returned', 'disputed')) then
    raise exception 'wrong_stage';
  end if;

  insert into inspections (rental_booking_id, stage, confirmed_by_profile_id, confirmed_at)
  values (p_booking_id, p_stage, p_actor, now())
  on conflict (rental_booking_id, stage) where rental_booking_id is not null and stage in ('customer_receipt', 'return') do nothing;
  select id into v_inspection from inspections where rental_booking_id = p_booking_id and stage = p_stage;
  if (select count(*) from inspection_photos where inspection_id = v_inspection) >= 12 then raise exception 'too_many_photos'; end if;
  insert into inspection_photos (inspection_id, storage_path, sha256, captured_at, uploaded_by)
  values (v_inspection, p_storage_path, p_sha256, now(), p_actor);
  return v_inspection;
end $$;

-- Evidence is append-only: no edits or deletes, even by server code.
create or replace function app.inspection_photos_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'inspection_photos_append_only';
end $$;
drop trigger if exists inspection_photos_no_change on public.inspection_photos;
create trigger inspection_photos_no_change before update or delete on public.inspection_photos
  for each row execute function app.inspection_photos_append_only();

revoke execute on function public.add_inspection_photo(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.add_inspection_photo(uuid, text, uuid, text, text) to service_role;
