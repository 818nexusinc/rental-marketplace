-- 0044_customer_rating_disputes.sql
-- A customer can dispute a store's rating of them once (staff get a case); staff can hide a
-- rating that breaks the rules (abuse, private details, not about the order), or restore it.
-- Ratings stay append-only: moderation lives in its own table. Hidden ratings leave the
-- averages stores see; the customer still sees them, marked hidden, with staff's reason.

create table public.customer_rating_moderation (
  rating_id uuid primary key references public.customer_ratings (id),
  disputed_at timestamptz,
  dispute_reason text check (char_length(dispute_reason) <= 500),
  status text not null default 'shown' check (status in ('shown', 'hidden')),
  hidden_reason text check (char_length(hidden_reason) <= 500),
  hidden_by uuid references public.profiles (id),
  hidden_at timestamptz
);
alter table public.customer_rating_moderation enable row level security;
create policy customer_rating_moderation_staff_read on public.customer_rating_moderation for select
  using (app.has_staff_role('{support,compliance,admin,super_admin}'));
grant select on public.customer_rating_moderation to authenticated;
grant select, insert, update on public.customer_rating_moderation to service_role;

create or replace function app.customer_rating_visible(p_rating_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from customer_rating_moderation x where x.rating_id = p_rating_id and x.status = 'hidden');
$$;

-- The rated customer disputes a rating once, with a reason; staff get a case.
create or replace function public.dispute_customer_rating(p_rating_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from customer_ratings r where r.id = p_rating_id and r.customer_profile_id = auth.uid())
    then raise exception 'not_allowed'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  if char_length(trim(p_reason)) > 500 then raise exception 'too_long'; end if;
  if exists (select 1 from customer_rating_moderation x where x.rating_id = p_rating_id and x.disputed_at is not null)
    then raise exception 'already_disputed'; end if;
  insert into customer_rating_moderation (rating_id, disputed_at, dispute_reason) values (p_rating_id, now(), trim(p_reason))
  on conflict (rating_id) do update set disputed_at = now(), dispute_reason = excluded.dispute_reason;
  perform public.open_exception_once('reviews', 'rating_dispute', 'low', 'Customer disputes a store''s rating', 'customer_rating', p_rating_id::text,
    'Read the rating, its note and the order. Hide it only if it breaks the rules (abuse, private details, not about the order).');
end $$;
revoke execute on function public.dispute_customer_rating(uuid, text) from public, anon;
grant execute on function public.dispute_customer_rating(uuid, text) to authenticated;

-- Staff hide or restore a rating, with a reason (server-side, role checked here).
create or replace function public.moderate_customer_rating(p_rating_id uuid, p_staff uuid, p_hide boolean, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('support', 'compliance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  if not exists (select 1 from customer_ratings where id = p_rating_id) then raise exception 'not_found'; end if;
  if p_hide and coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  insert into customer_rating_moderation (rating_id, status, hidden_reason, hidden_by, hidden_at)
  values (p_rating_id, case when p_hide then 'hidden' else 'shown' end,
          case when p_hide then left(trim(p_reason), 500) end, case when p_hide then p_staff end, case when p_hide then now() end)
  on conflict (rating_id) do update set status = excluded.status, hidden_reason = excluded.hidden_reason,
    hidden_by = excluded.hidden_by, hidden_at = excluded.hidden_at;
  update exception_items set status = 'resolved', resolved_at = now()
  where related_type = 'customer_rating' and related_id = p_rating_id::text and status in ('open', 'in_progress');
end $$;
revoke execute on function public.moderate_customer_rating(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.moderate_customer_rating(uuid, uuid, boolean, text) to service_role;

-- Averages leave hidden ratings out.
create or replace function public.customer_passports(p_org uuid, p_order_numbers text[])
returns table (order_number text, customer_name text, member_since date, verified_kinds text[], test_kinds text[],
               completed_rentals int, completed_purchases int, late_returns int, problem_returns int, address_source text,
               rating_avg numeric, rating_count int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select o.order_number, o.customer_profile_id as pid
    from orders o join vendor_orders vo on vo.order_id = o.id
    where vo.organization_id = p_org and o.order_number = any (p_order_numbers)
      and exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid())
  ), latest as (
    select distinct on (vr.profile_id, vr.kind, vr.is_sandbox) vr.profile_id, vr.kind::text as kind, vr.is_sandbox, vr.outcome, vr.expires_at
    from verification_records vr where vr.profile_id in (select pid from mine)
    order by vr.profile_id, vr.kind, vr.is_sandbox, vr.decided_at desc
  ), done as (
    select o.customer_profile_id as pid, rb.status as r_status, rb.returned_at, rb.ends_at, sf.status as s_status
    from orders o
    join vendor_orders vo on vo.order_id = o.id
    join order_items oi on oi.vendor_order_id = vo.id
    left join rental_bookings rb on rb.order_item_id = oi.id
    left join sale_fulfilments sf on sf.order_item_id = oi.id
    where o.customer_profile_id in (select pid from mine) and not o.is_demo
  )
  select m.order_number, app.short_name(p.display_name), p.created_at::date,
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.profile_id = m.pid and not l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.profile_id = m.pid and l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    (select count(*) from done d where d.pid = m.pid and d.r_status in ('returned', 'completed'))::int,
    (select count(*) from done d where d.pid = m.pid and d.s_status = 'completed')::int,
    (select count(*) from done d where d.pid = m.pid and d.returned_at > d.ends_at + interval '1 day')::int,
    (select count(*) from done d where d.pid = m.pid and d.r_status = 'disputed')::int,
    app.address_source(m.pid),
    (select round(avg(r.rating), 1) from customer_ratings r where r.customer_profile_id = m.pid and app.customer_rating_visible(r.id)),
    (select count(*) from customer_ratings r where r.customer_profile_id = m.pid and app.customer_rating_visible(r.id))::int
  from mine m join profiles p on p.id = m.pid;
$$;
revoke execute on function public.customer_passports(uuid, text[]) from public, anon;
grant execute on function public.customer_passports(uuid, text[]) to authenticated;

create or replace function public.my_passport()
returns table (customer_name text, member_since date, verified_kinds text[], test_kinds text[],
               completed_rentals int, completed_purchases int, late_returns int, problem_returns int, address_source text,
               rating_avg numeric, rating_count int)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as pid where auth.uid() is not null),
  latest as (
    select distinct on (vr.kind, vr.is_sandbox) vr.kind::text as kind, vr.is_sandbox, vr.outcome, vr.expires_at
    from verification_records vr where vr.profile_id = (select pid from me)
    order by vr.kind, vr.is_sandbox, vr.decided_at desc
  ), done as (
    select rb.status as r_status, rb.returned_at, rb.ends_at, sf.status as s_status
    from orders o
    join vendor_orders vo on vo.order_id = o.id
    join order_items oi on oi.vendor_order_id = vo.id
    left join rental_bookings rb on rb.order_item_id = oi.id
    left join sale_fulfilments sf on sf.order_item_id = oi.id
    where o.customer_profile_id = (select pid from me) and not o.is_demo
  )
  select app.short_name(p.display_name), p.created_at::date,
    coalesce((select array_agg(l.kind order by l.kind) from latest l where not l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    coalesce((select array_agg(l.kind order by l.kind) from latest l where l.is_sandbox and l.outcome = 'verified' and (l.expires_at is null or l.expires_at > now())), '{}'),
    (select count(*) from done d where d.r_status in ('returned', 'completed'))::int,
    (select count(*) from done d where d.s_status = 'completed')::int,
    (select count(*) from done d where d.returned_at > d.ends_at + interval '1 day')::int,
    (select count(*) from done d where d.r_status = 'disputed')::int,
    app.address_source(p.id),
    (select round(avg(r.rating), 1) from customer_ratings r where r.customer_profile_id = p.id and app.customer_rating_visible(r.id)),
    (select count(*) from customer_ratings r where r.customer_profile_id = p.id and app.customer_rating_visible(r.id))::int
  from me join profiles p on p.id = me.pid;
$$;
revoke execute on function public.my_passport() from public, anon;
grant execute on function public.my_passport() to authenticated;

-- The customer's list now carries the rating id and its dispute / hidden state.
drop function public.my_customer_ratings();
create or replace function public.my_customer_ratings()
returns table (id uuid, store_name text, rating smallint, note text, rated_at timestamptz, order_number text,
               disputed_at timestamptz, hidden boolean, hidden_reason text)
language sql stable security definer set search_path = public as $$
  select r.id, org.display_name, r.rating, r.note, r.created_at, o.order_number,
         x.disputed_at, coalesce(x.status = 'hidden', false), x.hidden_reason
  from customer_ratings r
  join organizations org on org.id = r.organization_id
  join vendor_orders vo on vo.id = r.vendor_order_id
  join orders o on o.id = vo.order_id
  left join customer_rating_moderation x on x.rating_id = r.id
  where r.customer_profile_id = auth.uid()
  order by r.created_at desc;
$$;
revoke execute on function public.my_customer_ratings() from public, anon;
grant execute on function public.my_customer_ratings() to authenticated;

-- Staff queue: disputed ratings first, then the newest.
create or replace function public.staff_customer_ratings(p_staff uuid)
returns table (id uuid, store_name text, customer_name text, rating smallint, note text, rated_at timestamptz, order_number text,
               disputed_at timestamptz, dispute_reason text, hidden boolean, hidden_reason text)
language sql stable security definer set search_path = public as $$
  select r.id, org.display_name, app.short_name(p.display_name), r.rating, r.note, r.created_at, o.order_number,
         x.disputed_at, x.dispute_reason, coalesce(x.status = 'hidden', false), x.hidden_reason
  from customer_ratings r
  join organizations org on org.id = r.organization_id
  join profiles p on p.id = r.customer_profile_id
  join vendor_orders vo on vo.id = r.vendor_order_id
  join orders o on o.id = vo.order_id
  left join customer_rating_moderation x on x.rating_id = r.id
  where exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('support', 'compliance', 'admin', 'super_admin'))
  order by (x.disputed_at is not null and coalesce(x.status, 'shown') = 'shown') desc, r.created_at desc
  limit 200;
$$;
revoke execute on function public.staff_customer_ratings(uuid) from public, anon, authenticated;
grant execute on function public.staff_customer_ratings(uuid) to service_role;
