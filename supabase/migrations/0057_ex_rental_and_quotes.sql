-- 0057_ex_rental_and_quotes.sql
-- Advanced commerce (spec §41, §42):
-- 1. Ex-rental sales: a store marks a listing it sells as ex-rental; buyers see that, and how
--    many times it was rented here (counted from completed rentals, never edited by hand).
-- 2. Rental quotes: a customer (often a business or an event) asks for a quote for several
--    units over some dates; the store answers with a total price and deposit or declines; the
--    customer accepts by paying through the normal rental checkout at the quoted amount (the
--    quote is the store's approval). Quotes expire after 7 days. Sales keep list prices.

alter table public.products add column ex_rental boolean not null default false;

create or replace function public.set_ex_rental(p_product uuid, p_value boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organization_id into v_org from products where id = p_product;
  if v_org is null or not app.is_org_member(v_org, '{owner,manager}') then raise exception 'not_allowed'; end if;
  update products set ex_rental = p_value where id = p_product;
end $$;
revoke execute on function public.set_ex_rental(uuid, boolean) from public, anon;
grant execute on function public.set_ex_rental(uuid, boolean) to authenticated;

create or replace function public.listing_history(p_share_code text)
returns table (ex_rental boolean, times_rented int, listed_since date)
language sql stable security definer set search_path = public as $$
  select p.ex_rental,
    (select count(*) from rental_bookings rb join order_items oi on oi.id = rb.order_item_id join product_offers po on po.id = oi.offer_id
       join orders o on o.id = (select vo.order_id from vendor_orders vo where vo.id = oi.vendor_order_id)
     where po.product_id = p.id and rb.status in ('returned', 'completed') and not o.is_demo)::int,
    p.created_at::date
  from products p where p.share_code = p_share_code and p.status = 'published';
$$;
grant execute on function public.listing_history(text) to anon, authenticated;

create table public.rental_quotes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  organization_id uuid not null references public.organizations (id),
  customer_profile_id uuid not null references public.profiles (id),
  quantity int not null check (quantity between 1 and 500),
  start_on date not null,
  end_on date not null check (end_on > start_on),
  business_name text check (char_length(business_name) <= 120),
  message text not null check (char_length(message) between 1 and 1000),
  status text not null default 'requested' check (status in ('requested', 'quoted', 'declined', 'withdrawn', 'expired', 'ordered')),
  quoted_subtotal_cents int check (quoted_subtotal_cents > 0),
  quoted_deposit_cents int check (quoted_deposit_cents >= 0),
  store_note text check (char_length(store_note) <= 1000),
  answered_by uuid references public.profiles (id),
  quoted_at timestamptz,
  expires_at timestamptz,
  order_id uuid references public.orders (id),
  created_at timestamptz not null default now()
);
create unique index rental_quotes_one_open on public.rental_quotes (product_id, customer_profile_id) where status in ('requested', 'quoted');
alter table public.rental_quotes enable row level security;
create policy rental_quotes_read on public.rental_quotes for select
  using (customer_profile_id = auth.uid() or app.is_org_member(organization_id) or app.has_staff_role('{support,admin,super_admin}'));
grant select on public.rental_quotes to authenticated;
grant select, update on public.rental_quotes to service_role;

create or replace function public.request_rental_quote(p_share_code text, p_quantity int, p_start date, p_end date, p_business text, p_message text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare p record; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select pr.id, pr.organization_id, ip.quantity_on_hand into p
  from products pr join product_offers po on po.product_id = pr.id and po.offer_type = 'rent' and po.is_active
  join inventory_pools ip on ip.product_id = pr.id join organizations o on o.id = pr.organization_id and o.status = 'active'
  where pr.share_code = p_share_code and pr.status = 'published' limit 1;
  if p.id is null then raise exception 'listing_unavailable'; end if;
  if app.is_org_member(p.organization_id) then raise exception 'own_listing'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > p.quantity_on_hand then raise exception 'invalid_quantity'; end if;
  if p_start is null or p_end is null or p_end <= p_start or p_start < (now() at time zone 'America/Moncton')::date then raise exception 'invalid_dates'; end if;
  if coalesce(trim(p_message), '') = '' then raise exception 'message_required'; end if;
  if (select count(*) from rental_quotes where customer_profile_id = auth.uid() and status in ('requested', 'quoted')) >= 5 then raise exception 'too_many_open'; end if;
  insert into rental_quotes (product_id, organization_id, customer_profile_id, quantity, start_on, end_on, business_name, message)
  values (p.id, p.organization_id, auth.uid(), p_quantity, p_start, p_end, nullif(left(trim(coalesce(p_business, '')), 120), ''), left(trim(p_message), 1000))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.request_rental_quote(text, int, date, date, text, text) from public, anon;
grant execute on function public.request_rental_quote(text, int, date, date, text, text) to authenticated;

create or replace function public.answer_rental_quote(p_id uuid, p_subtotal_cents int, p_deposit_cents int, p_note text, p_decline boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare q rental_quotes%rowtype;
begin
  select * into q from rental_quotes where id = p_id for update;
  if not found or not app.is_org_member(q.organization_id, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if q.status <> 'requested' then raise exception 'already_answered'; end if;
  if p_decline then
    update rental_quotes set status = 'declined', store_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''), answered_by = auth.uid(), quoted_at = now() where id = p_id;
    return;
  end if;
  if p_subtotal_cents is null or p_subtotal_cents < 100 or p_subtotal_cents > 10000000 then raise exception 'invalid_amount'; end if;
  if p_deposit_cents is null or p_deposit_cents < 0 or p_deposit_cents > 10000000 then raise exception 'invalid_amount'; end if;
  update rental_quotes set status = 'quoted', quoted_subtotal_cents = p_subtotal_cents, quoted_deposit_cents = p_deposit_cents,
    store_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''), answered_by = auth.uid(), quoted_at = now(), expires_at = now() + interval '7 days'
  where id = p_id;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', q.organization_id, 'rental_quote', p_id::text, 'quoted', jsonb_build_object('subtotal', p_subtotal_cents, 'deposit', p_deposit_cents));
end $$;
revoke execute on function public.answer_rental_quote(uuid, int, int, text, boolean) from public, anon;
grant execute on function public.answer_rental_quote(uuid, int, int, text, boolean) to authenticated;

create or replace function public.withdraw_rental_quote(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update rental_quotes set status = 'withdrawn' where id = p_id and customer_profile_id = auth.uid() and status in ('requested', 'quoted');
  if not found then raise exception 'not_allowed'; end if;
end $$;
revoke execute on function public.withdraw_rental_quote(uuid) from public, anon;
grant execute on function public.withdraw_rental_quote(uuid) to authenticated;

-- Service role, at checkout: the open, unexpired quote of this customer (or nothing).
create or replace function public.quote_for_checkout(p_id uuid, p_customer uuid)
returns table (id uuid, share_code text, quantity int, start_on date, end_on date, subtotal_cents int, deposit_cents int, answered_by uuid, booking_mode text, title text)
language plpgsql security definer set search_path = public as $$
begin
  update rental_quotes set status = 'expired' where rental_quotes.id = p_id and status = 'quoted' and expires_at < now();
  return query
    select q.id, p.share_code, q.quantity, q.start_on, q.end_on, q.quoted_subtotal_cents, q.quoted_deposit_cents, q.answered_by, po.booking_mode, p.title
    from rental_quotes q join products p on p.id = q.product_id join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active
    where q.id = p_id and q.customer_profile_id = p_customer and q.status = 'quoted' and q.expires_at >= now();
end $$;
revoke execute on function public.quote_for_checkout(uuid, uuid) from public, anon, authenticated;
grant execute on function public.quote_for_checkout(uuid, uuid) to service_role;

create or replace function public.mark_quote_ordered(p_id uuid, p_order uuid)
returns void
language sql security definer set search_path = public as $$
  update rental_quotes set status = 'ordered', order_id = p_order where id = p_id and status = 'quoted';
$$;
revoke execute on function public.mark_quote_ordered(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mark_quote_ordered(uuid, uuid) to service_role;
