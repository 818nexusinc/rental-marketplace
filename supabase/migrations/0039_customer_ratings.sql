-- 0039_customer_ratings.sql
-- Stores rate the customer after a completed order (Trust Passport, two-sided). One rating per
-- store order, 1 to 5, by the store's team, within 60 days of completion, with an optional
-- private note. Other stores see only the average and count on the customer summary; the
-- customer can see ratings about them. Ratings never change prices, eligibility or risk rules.

create table public.customer_ratings (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null unique references public.vendor_orders (id),
  organization_id uuid not null references public.organizations (id),
  customer_profile_id uuid not null references public.profiles (id),
  rated_by uuid not null references public.profiles (id),
  rating smallint not null check (rating between 1 and 5),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index customer_ratings_customer_idx on public.customer_ratings (customer_profile_id);

alter table public.customer_ratings enable row level security;
create policy customer_ratings_member_read on public.customer_ratings for select
  using (exists (select 1 from organization_members m where m.organization_id = customer_ratings.organization_id and m.profile_id = auth.uid()));
create policy customer_ratings_subject_read on public.customer_ratings for select using (customer_profile_id = auth.uid());
create policy customer_ratings_staff_read on public.customer_ratings for select using (app.has_staff_role('{support,compliance,admin,super_admin}'));
grant select on public.customer_ratings to authenticated;
grant select, insert on public.customer_ratings to service_role;

-- Ratings are a record: no edits or deletes.
create or replace function app.customer_ratings_append_only() returns trigger
language plpgsql as $$ begin raise exception 'customer_ratings_append_only'; end $$;
create trigger customer_ratings_no_change before update or delete on public.customer_ratings
  for each row execute function app.customer_ratings_append_only();

create or replace function public.rate_customer(p_org uuid, p_order_number text, p_rating int, p_note text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_vo uuid;
  v_customer uuid;
  v_done timestamptz;
  v_id uuid;
begin
  if not exists (select 1 from organization_members m where m.organization_id = p_org and m.profile_id = auth.uid()
                 and m.role in ('owner', 'manager', 'staff')) then
    raise exception 'not_allowed';
  end if;
  select vo.id, o.customer_profile_id into v_vo, v_customer
    from vendor_orders vo join orders o on o.id = vo.order_id
   where vo.organization_id = p_org and o.order_number = p_order_number;
  if v_vo is null then raise exception 'not_allowed'; end if;
  if v_customer = auth.uid() then raise exception 'not_allowed'; end if;
  if exists (select 1 from customer_ratings r where r.vendor_order_id = v_vo) then raise exception 'already_rated'; end if;
  v_done := app.vendor_order_completed_at(v_vo);
  if v_done is null then raise exception 'not_completed'; end if;
  if v_done < now() - interval '60 days' then raise exception 'too_late'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'invalid_rating'; end if;
  if char_length(coalesce(p_note, '')) > 500 then raise exception 'too_long'; end if;
  insert into customer_ratings (vendor_order_id, organization_id, customer_profile_id, rated_by, rating, note)
  values (v_vo, p_org, v_customer, auth.uid(), p_rating, trim(coalesce(p_note, '')))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.rate_customer(uuid, text, int, text) from public, anon;
grant execute on function public.rate_customer(uuid, text, int, text) to authenticated;

-- The customer summary now carries stores' ratings (average and count, never other stores' notes).
drop function public.customer_passports(uuid, text[]);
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
    (select round(avg(r.rating), 1) from customer_ratings r where r.customer_profile_id = m.pid),
    (select count(*) from customer_ratings r where r.customer_profile_id = m.pid)::int
  from mine m join profiles p on p.id = m.pid;
$$;
revoke execute on function public.customer_passports(uuid, text[]) from public, anon;
grant execute on function public.customer_passports(uuid, text[]) to authenticated;
