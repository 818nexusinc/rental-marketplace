-- 0052_listing_blocks.sql
-- Vendor Business OS (spec §80, §82): a store blocks dates on a listing for a booking taken
-- outside the platform (phone, walk-in, another site), for maintenance or repair, or for its
-- own use. A block is a real reservation in the pool, so the same database rules that stop
-- double-booking also stop a block from overlapping paid bookings, and the public calendar shows
-- those days as unavailable. Offline bookings can record who and how much for the store's own
-- records (private to the store; no money moves through the platform for them).

create table public.listing_blocks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  product_id uuid not null references public.products (id),
  reservation_id uuid not null unique references public.reservations (id),
  kind text not null check (kind in ('offline_booking', 'maintenance', 'own_use')),
  starts_on date not null,
  ends_on date not null,
  quantity int not null check (quantity between 1 and 999),
  customer_name text check (char_length(customer_name) <= 120),
  amount_cents int check (amount_cents between 0 and 10000000),
  note text check (char_length(note) <= 500),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint block_dates check (ends_on >= starts_on and ends_on - starts_on <= 365),
  constraint booking_fields_only_for_bookings check (kind = 'offline_booking' or (customer_name is null and amount_cents is null))
);
create index listing_blocks_product_idx on public.listing_blocks (product_id, starts_on);
alter table public.listing_blocks enable row level security;
create policy listing_blocks_members_read on public.listing_blocks for select
  using (app.is_org_member(organization_id) or app.has_staff_role('{support,admin,super_admin}'));
grant select on public.listing_blocks to authenticated;
grant select, insert, update on public.listing_blocks to service_role;

create or replace function public.block_listing_dates(
  p_product uuid, p_starts_on date, p_ends_on date, p_quantity int, p_kind text,
  p_customer_name text default null, p_amount_cents int default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v record; v_res uuid; v_id uuid;
begin
  select p.organization_id, ip.id as pool_id, fl.time_zone into v
  from products p join inventory_pools ip on ip.product_id = p.id join fulfilment_locations fl on fl.id = ip.location_id
  where p.id = p_product limit 1;
  if v.pool_id is null then raise exception 'not_found'; end if;
  if not app.is_org_member(v.organization_id, '{owner,manager,staff,warehouse}') then raise exception 'not_allowed'; end if;
  if p_kind not in ('offline_booking', 'maintenance', 'own_use') then raise exception 'invalid_kind'; end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then raise exception 'invalid_dates'; end if;
  if p_ends_on < (now() at time zone v.time_zone)::date then raise exception 'in_the_past'; end if;
  if p_ends_on - p_starts_on > 365 then raise exception 'too_long'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'invalid_quantity'; end if;

  -- Same checks as a booking: fails with insufficient_inventory if it would overlap.
  v_res := app.reserve_pool(v.pool_id, p_quantity, case when p_kind = 'maintenance' then 'maintenance' else 'blackout' end,
    tstzrange(p_starts_on::timestamp at time zone v.time_zone, (p_ends_on + 1)::timestamp at time zone v.time_zone, '[)'));
  update reservations set status = 'confirmed' where id = v_res;

  insert into listing_blocks (organization_id, product_id, reservation_id, kind, starts_on, ends_on, quantity, customer_name, amount_cents, note, created_by)
  values (v.organization_id, p_product, v_res, p_kind, p_starts_on, p_ends_on, p_quantity,
          case when p_kind = 'offline_booking' then nullif(left(trim(coalesce(p_customer_name, '')), 120), '') end,
          case when p_kind = 'offline_booking' then p_amount_cents end,
          nullif(left(trim(coalesce(p_note, '')), 500), ''), auth.uid())
  returning id into v_id;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', v.organization_id, 'listing_block', v_id::text, 'created',
          jsonb_build_object('kind', p_kind, 'from', p_starts_on, 'to', p_ends_on, 'quantity', p_quantity));
  return v_id;
end $$;
revoke execute on function public.block_listing_dates(uuid, date, date, int, text, text, int, text) from public, anon;
grant execute on function public.block_listing_dates(uuid, date, date, int, text, text, int, text) to authenticated;

create or replace function public.cancel_listing_block(p_block uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare b listing_blocks%rowtype;
begin
  select * into b from listing_blocks where id = p_block for update;
  if not found or not app.is_org_member(b.organization_id, '{owner,manager,staff,warehouse}') then raise exception 'not_allowed'; end if;
  if b.cancelled_at is not null then return; end if;
  update listing_blocks set cancelled_at = now() where id = p_block;
  update reservations set status = 'released' where id = b.reservation_id and status in ('held', 'confirmed');
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action)
  values (auth.uid(), 'user', b.organization_id, 'listing_block', p_block::text, 'cancelled');
end $$;
revoke execute on function public.cancel_listing_block(uuid) from public, anon;
grant execute on function public.cancel_listing_block(uuid) to authenticated;

-- The store's calendar: blocks plus platform bookings for its listings over a window.
create or replace function public.store_calendar(p_org uuid, p_from date, p_days int default 42)
returns table (product_id uuid, title text, share_code text, on_hand int, kind text, starts_on date, ends_on date, quantity int,
               label text, block_id uuid, order_number text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org) then raise exception 'not_allowed'; end if;
  if p_days < 1 or p_days > 120 then raise exception 'days_out_of_range'; end if;
  return query
    select p.id, p.title, p.share_code, ip.quantity_on_hand, b.kind, b.starts_on, b.ends_on, b.quantity,
           coalesce(b.customer_name, b.note), b.id, null::text
    from listing_blocks b join products p on p.id = b.product_id join inventory_pools ip on ip.product_id = p.id
    where b.organization_id = p_org and b.cancelled_at is null and b.ends_on >= p_from and b.starts_on < p_from + p_days
    union all
    select p.id, p.title, p.share_code, ip.quantity_on_hand, 'booking', (rb.starts_at at time zone 'America/Moncton')::date, ((rb.ends_at - interval '1 second') at time zone 'America/Moncton')::date, oi.quantity,
           app.short_name(pr.display_name), null::uuid, o.order_number
    from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id
    join orders o on o.id = vo.order_id join products p on p.id = (select po.product_id from product_offers po where po.id = oi.offer_id)
    join inventory_pools ip on ip.product_id = p.id left join profiles pr on pr.id = o.customer_profile_id
    where vo.organization_id = p_org and rb.status in ('requested', 'confirmed', 'active') and (rb.ends_at at time zone 'America/Moncton')::date >= p_from and (rb.starts_at at time zone 'America/Moncton')::date < p_from + p_days
    order by 6, 2;
end $$;
revoke execute on function public.store_calendar(uuid, date, int) from public, anon;
grant execute on function public.store_calendar(uuid, date, int) to authenticated;
