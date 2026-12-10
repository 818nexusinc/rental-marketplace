-- 0048_sale_returns.sql
-- Returns for purchases (spec §44). Each store chooses its own returns window for sales
-- (none, 7, 14 or 30 days after pick-up or delivery). The window in force when the order is
-- placed is copied onto the order, so a later change never affects past orders.
-- Within the window the buyer asks to return an item with a reason; the store accepts or
-- declines (a decline needs a note and opens a low-severity staff case, so the buyer can be
-- heard); once the item is back, the store refunds through the normal refund path, and the
-- refund marks the return done. Giveaways have no returns. Money never moves in here.

alter table public.organizations
  add column sale_return_days int not null default 0 check (sale_return_days in (0, 7, 14, 30)),
  add column sale_return_note text check (char_length(sale_return_note) <= 300);

alter table public.vendor_orders add column return_days int;

create or replace function app.snapshot_return_days() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.return_days is null then
    select sale_return_days into new.return_days from organizations where id = new.organization_id;
  end if;
  return new;
end $$;
create trigger vendor_orders_return_days before insert on public.vendor_orders
  for each row execute function app.snapshot_return_days();

-- Owner or manager sets the store's policy.
create or replace function public.set_sale_return_policy(p_org uuid, p_days int, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not app.is_org_member(p_org, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if p_days not in (0, 7, 14, 30) then raise exception 'invalid_days'; end if;
  update organizations set sale_return_days = p_days, sale_return_note = nullif(left(trim(coalesce(p_note, '')), 300), '') where id = p_org;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  values (auth.uid(), 'user', p_org, 'organization', p_org::text, 'return_policy_set', jsonb_build_object('days', p_days));
end $$;
revoke execute on function public.set_sale_return_policy(uuid, int, text) from public, anon;
grant execute on function public.set_sale_return_policy(uuid, int, text) to authenticated;

create table public.sale_return_requests (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null references public.vendor_orders (id),
  order_item_id uuid not null references public.order_items (id),
  requested_by uuid not null references public.profiles (id),
  reason text not null check (char_length(reason) between 1 and 1000),
  status text not null default 'requested' check (status in ('requested', 'accepted', 'declined', 'refunded', 'withdrawn')),
  store_note text check (char_length(store_note) <= 1000),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index sale_return_requests_one_open on public.sale_return_requests (order_item_id)
  where status in ('requested', 'accepted');
alter table public.sale_return_requests enable row level security;
create policy sale_return_requests_read on public.sale_return_requests for select using (
  requested_by = auth.uid()
  or exists (select 1 from vendor_orders vo where vo.id = vendor_order_id and app.is_org_member(vo.organization_id))
  or app.has_staff_role('{support,compliance,finance,admin,super_admin}'));
grant select on public.sale_return_requests to authenticated;
grant select, insert, update on public.sale_return_requests to service_role;

-- When the purchase was picked up or delivered (its move to 'completed').
create or replace function app.sale_completed_at(p_fulfilment uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(h.created_at) from order_status_history h
  where h.subject_type = 'sale_fulfilment' and h.subject_id = p_fulfilment and h.to_status = 'completed';
$$;

-- The buyer's view: can this order be returned, until when, and any request so far.
create or replace function public.sale_return_status(p_order_number text)
returns table (return_days int, return_until timestamptz, eligible boolean, reason text, request_id uuid, request_status text, store_note text, store_policy_note text)
language plpgsql stable security definer set search_path = public as $$
declare v record; v_done timestamptz; r record;
begin
  select o.customer_profile_id, o.is_demo, vo.id as vo_id, vo.return_days, oi.id as item_id, oi.line_subtotal_cents, sf.id as sf_id, sf.status as sf_status,
         org.sale_return_note
    into v
  from orders o join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
  join sale_fulfilments sf on sf.order_item_id = oi.id join organizations org on org.id = vo.organization_id
  where o.order_number = p_order_number limit 1;
  if v.vo_id is null or v.customer_profile_id is distinct from auth.uid() then return; end if;
  v_done := app.sale_completed_at(v.sf_id);
  select * into r from sale_return_requests x where x.order_item_id = v.item_id order by x.created_at desc limit 1;
  return query select coalesce(v.return_days, 0), case when v_done is not null and coalesce(v.return_days, 0) > 0 then v_done + make_interval(days => v.return_days) end,
    (coalesce(v.return_days, 0) > 0 and v.line_subtotal_cents > 0 and v.sf_status = 'completed' and v_done is not null
       and now() <= v_done + make_interval(days => v.return_days) and (r.id is null or r.status in ('declined', 'withdrawn'))),
    case when v.line_subtotal_cents = 0 then 'giveaway' when coalesce(v.return_days, 0) = 0 then 'no_returns'
         when v.sf_status <> 'completed' then 'not_picked_up' when now() > v_done + make_interval(days => v.return_days) then 'window_closed'
         when r.status in ('requested', 'accepted', 'refunded') then 'already_requested' end,
    r.id, r.status, r.store_note, v.sale_return_note;
end $$;
revoke execute on function public.sale_return_status(text) from public, anon;
grant execute on function public.sale_return_status(text) to authenticated;

create or replace function public.request_sale_return(p_order_number text, p_reason text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare s record; v record; v_id uuid;
begin
  select * into s from public.sale_return_status(p_order_number);
  if s is null or s.return_days is null then raise exception 'not_found'; end if;
  if not s.eligible then raise exception '%', coalesce(s.reason, 'not_eligible'); end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  select vo.id as vo_id, vo.organization_id, oi.id as item_id into v
  from orders o join vendor_orders vo on vo.order_id = o.id join order_items oi on oi.vendor_order_id = vo.id
  where o.order_number = p_order_number limit 1;
  insert into sale_return_requests (vendor_order_id, order_item_id, requested_by, reason)
  values (v.vo_id, v.item_id, auth.uid(), left(trim(p_reason), 1000)) returning id into v_id;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action)
  values (auth.uid(), 'user', v.organization_id, 'sale_return_request', v_id::text, 'requested');
  return v_id;
end $$;
revoke execute on function public.request_sale_return(text, text) from public, anon;
grant execute on function public.request_sale_return(text, text) to authenticated;

create or replace function public.withdraw_sale_return(p_request uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update sale_return_requests set status = 'withdrawn', decided_at = now()
  where id = p_request and requested_by = auth.uid() and status = 'requested';
  if not found then raise exception 'not_allowed'; end if;
end $$;
revoke execute on function public.withdraw_sale_return(uuid) from public, anon;
grant execute on function public.withdraw_sale_return(uuid) to authenticated;

-- Owner or manager answers. A decline needs a note and opens a staff case.
create or replace function public.answer_sale_return(p_request uuid, p_accept boolean, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select x.*, vo.organization_id into v from sale_return_requests x join vendor_orders vo on vo.id = x.vendor_order_id
  where x.id = p_request for update of x;
  if v.id is null or not app.is_org_member(v.organization_id, '{owner,manager}') then raise exception 'not_allowed'; end if;
  if v.status <> 'requested' then raise exception 'already_answered'; end if;
  if not p_accept and coalesce(trim(p_note), '') = '' then raise exception 'note_required'; end if;
  update sale_return_requests set status = case when p_accept then 'accepted' else 'declined' end,
    store_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''), decided_by = auth.uid(), decided_at = now()
  where id = p_request;
  if not p_accept then
    perform public.open_exception_once('orders', 'return_declined', 'low', 'Store declined a return request', 'sale_return_request', p_request::text,
      'Read the buyer''s reason and the store''s note. Step in only if the store''s own returns policy wasn''t followed.');
  end if;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action)
  values (auth.uid(), 'user', v.organization_id, 'sale_return_request', p_request::text, case when p_accept then 'accepted' else 'declined' end);
end $$;
revoke execute on function public.answer_sale_return(uuid, boolean, text) from public, anon;
grant execute on function public.answer_sale_return(uuid, boolean, text) to authenticated;

-- A succeeded refund on an order closes its accepted return.
create or replace function app.close_return_on_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'succeeded' then
    update sale_return_requests x set status = 'refunded'
    from payments p join vendor_orders vo on vo.order_id = p.order_id
    where p.id = new.payment_id and x.vendor_order_id = vo.id and x.status = 'accepted';
  end if;
  return new;
end $$;
create trigger refunds_close_return after insert or update of status on public.refunds
  for each row execute function app.close_return_on_refund();

-- The store's queue of return requests.
create or replace function public.store_return_requests(p_org uuid)
returns table (id uuid, order_number text, title text, buyer_name text, reason text, status text, store_note text, created_at timestamptz, paid_cents int)
language sql stable security definer set search_path = public as $$
  select x.id, o.order_number, coalesce(oi.price_snapshot ->> 'title', ''), app.short_name(p.display_name), x.reason, x.status, x.store_note, x.created_at,
    oi.line_subtotal_cents + oi.tax_cents
  from sale_return_requests x join vendor_orders vo on vo.id = x.vendor_order_id join orders o on o.id = vo.order_id
  join order_items oi on oi.id = x.order_item_id join profiles p on p.id = x.requested_by
  where vo.organization_id = p_org and app.is_org_member(p_org)
  order by (x.status = 'requested') desc, (x.status = 'accepted') desc, x.created_at desc
  limit 100;
$$;
revoke execute on function public.store_return_requests(uuid) from public, anon;
grant execute on function public.store_return_requests(uuid) to authenticated;

-- Public: a listing's returns policy, shown before buying.
create or replace function public.listing_return_policy(p_share_code text)
returns table (return_days int, return_note text)
language sql stable security definer set search_path = public as $$
  select o.sale_return_days, o.sale_return_note
  from products p join organizations o on o.id = p.organization_id
  where p.share_code = p_share_code and p.status = 'published' and o.status = 'active';
$$;
grant execute on function public.listing_return_policy(text) to anon, authenticated;
