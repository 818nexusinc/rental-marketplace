-- 0054_cart.sql
-- Multi-store cart (spec §43). People add rentals (dates) and purchases (quantity) from any
-- stores to one cart and pay once. Each item still becomes its own order through the same
-- order functions, holds and ledger postings as "Book and pay"/"Buy now"; the orders share a
-- checkout group and one Stripe Checkout Session. For orders paid together, the payment
-- reference stored in payments.stripe_payment_intent_id and the ledger is
-- "<payment intent>/<order number>", so each order keeps its own posting and its store's
-- balance (vendor_amount_due) stays per order; the app strips the suffix before calling Stripe.
-- Pick-up only and instant-book only in the cart; delivery and booking requests stay per item.

-- Uses the carts / cart_items tables from 0004 (one open cart per person, RLS to the owner).
create unique index cart_items_one_per_offer on public.cart_items (cart_id, offer_id);
alter table public.cart_items add constraint cart_quantity_cap check (quantity <= 10);
grant select, insert, update, delete on public.carts, public.cart_items to authenticated;
grant select, update, delete on public.carts, public.cart_items to service_role;

create or replace function app.cart_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from cart_items where cart_id = new.cart_id) >= 10 then raise exception 'cart_full'; end if;
  return new;
end $$;
create trigger cart_items_limit before insert on public.cart_items for each row execute function app.cart_limit();

-- The person's cart with what each item is, for the cart page (prices are re-checked at checkout).
create or replace function public.my_cart()
returns table (item_id uuid, offer_id uuid, offer_type text, share_code text, title text, store_name text, quantity int,
               rental_start date, rental_end date, unit_price_cents int, booking_mode text, available boolean)
language sql stable security definer set search_path = public as $$
  select ci.id, ci.offer_id, po.offer_type::text, p.share_code, p.title, o.display_name, ci.quantity, ci.rental_start, ci.rental_end,
    case when po.offer_type = 'sale' then po.sale_price_cents else po.daily_rate_cents end,
    po.booking_mode,
    p.status = 'published' and po.is_active and o.status = 'active'
  from carts c join cart_items ci on ci.cart_id = c.id join product_offers po on po.id = ci.offer_id
  join products p on p.id = po.product_id join organizations o on o.id = p.organization_id
  where c.profile_id = auth.uid() and c.status = 'open'
  order by ci.created_at;
$$;
revoke execute on function public.my_cart() from public, anon;
grant execute on function public.my_cart() to authenticated;

alter table public.orders add column checkout_group uuid;
create index orders_checkout_group_idx on public.orders (checkout_group) where checkout_group is not null;

-- payments.stripe_payment_intent_id stays unique: grouped orders use "<pi>/<order number>".
alter table public.payments add constraint payment_reference_format
  check (stripe_payment_intent_id is null or stripe_payment_intent_id ~ '^[A-Za-z0-9_]+(/RM-[0-9A-F]{10})?$');

-- Service role tags the orders created for one cart checkout.
create or replace function public.set_checkout_group(p_order_ids uuid[], p_group uuid, p_customer uuid)
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update orders set checkout_group = p_group
  where id = any (p_order_ids) and customer_profile_id = p_customer and status = 'pending_payment' and checkout_group is null;
  get diagnostics n = row_count;
  if n <> coalesce(array_length(p_order_ids, 1), 0) then raise exception 'group_mismatch'; end if;
  return n;
end $$;
revoke execute on function public.set_checkout_group(uuid[], uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_checkout_group(uuid[], uuid, uuid) to service_role;

-- The orders of a checkout group, for the success and cancel pages.
create or replace function public.checkout_group_orders(p_group uuid)
returns table (order_id uuid, order_number text, status text, total_cents int)
language sql stable security definer set search_path = public as $$
  select o.id, o.order_number, o.status, o.total_charged_cents from orders o
  where o.checkout_group = p_group and (o.customer_profile_id = auth.uid() or current_user = 'service_role')
  order by o.created_at;
$$;
revoke execute on function public.checkout_group_orders(uuid) from public, anon;
grant execute on function public.checkout_group_orders(uuid) to authenticated, service_role;
