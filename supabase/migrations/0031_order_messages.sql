-- Order messages (spec §88 "secure messaging"): one conversation per store order, between the
-- customer and the store's team, so they can arrange pick-up, delivery and returns without
-- swapping phone numbers. Messages are append-only (nobody edits or deletes them), staff can read
-- them when a case needs it, and either side can report a conversation to staff.

create table public.order_messages (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null references public.vendor_orders (id) on delete cascade,
  author_profile_id uuid not null references public.profiles (id),
  author_side text not null check (author_side in ('customer', 'store')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index order_messages_conversation_idx on public.order_messages (vendor_order_id, created_at);
create index order_messages_author_idx on public.order_messages (author_profile_id, created_at desc);

-- Where each person has read up to, per conversation (store members each have their own).
create table public.order_message_reads (
  vendor_order_id uuid not null references public.vendor_orders (id) on delete cascade,
  profile_id uuid not null references public.profiles (id),
  last_read_at timestamptz not null default now(),
  primary key (vendor_order_id, profile_id)
);

-- Which side of a conversation this person is on: 'customer', 'store' or null (not part of it).
create or replace function app.conversation_side(p_vendor_order_id uuid, p_profile uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from vendor_orders vo join orders o on o.id = vo.order_id
                 where vo.id = p_vendor_order_id and o.customer_profile_id = p_profile) then 'customer'
    when exists (select 1 from vendor_orders vo join organization_members m on m.organization_id = vo.organization_id
                 where vo.id = p_vendor_order_id and m.profile_id = p_profile) then 'store'
  end;
$$;

-- A conversation stays open while the order is live and for 30 days after it is completed or cancelled.
create or replace function app.conversation_open(p_vendor_order_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select o.status not in ('completed', 'cancelled') or o.updated_at > now() - interval '30 days'
                   from vendor_orders vo join orders o on o.id = vo.order_id where vo.id = p_vendor_order_id), false);
$$;

alter table public.order_messages enable row level security;
alter table public.order_message_reads enable row level security;
create policy order_messages_party_read on public.order_messages for select
  using (app.conversation_side(vendor_order_id, auth.uid()) is not null);
create policy order_messages_staff_read on public.order_messages for select
  using (app.has_staff_role('{support,compliance,claims_reviewer,admin,super_admin}'));
create policy order_message_reads_own on public.order_message_reads for select using (profile_id = auth.uid());
-- No insert/update/delete for users: sending goes through send_order_message, and nothing edits a message.
revoke all on public.order_messages, public.order_message_reads from public, anon, authenticated;
grant select on public.order_messages, public.order_message_reads to authenticated;
grant select, insert on public.order_messages to service_role;
grant select, insert, update on public.order_message_reads to service_role;

-- The conversation behind an order number, for the signed-in person.
create or replace function public.order_conversation(p_order_number text)
returns table (vendor_order_id uuid, order_id uuid, organization_id uuid, side text, is_open boolean, store_name text, customer_name text)
language sql stable security definer set search_path = public as $$
  select vo.id, o.id, vo.organization_id, s.side, app.conversation_open(vo.id), org.display_name, app.short_name(p.display_name)
  from orders o
  join vendor_orders vo on vo.order_id = o.id
  join organizations org on org.id = vo.organization_id
  left join profiles p on p.id = o.customer_profile_id
  cross join lateral (select app.conversation_side(vo.id, auth.uid()) as side) s
  where o.order_number = p_order_number and s.side is not null
  limit 1;
$$;
revoke execute on function public.order_conversation(text) from public, anon;
grant execute on function public.order_conversation(text) to authenticated;

create or replace function public.send_order_message(p_vendor_order_id uuid, p_body text)
returns table (message_id uuid, side text)
language plpgsql security definer set search_path = public as $$
declare
  v_side text := app.conversation_side(p_vendor_order_id, auth.uid());
  v_body text := trim(coalesce(p_body, ''));
  v_id uuid;
begin
  if auth.uid() is null or v_side is null then raise exception 'not_allowed'; end if;
  if not app.conversation_open(p_vendor_order_id) then raise exception 'conversation_closed'; end if;
  if v_body = '' then raise exception 'empty_message'; end if;
  if char_length(v_body) > 2000 then raise exception 'too_long'; end if;
  if (select count(*) from order_messages m where m.author_profile_id = auth.uid() and m.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;
  insert into order_messages (vendor_order_id, author_profile_id, author_side, body)
  values (p_vendor_order_id, auth.uid(), v_side, v_body) returning id into v_id;
  insert into order_message_reads (vendor_order_id, profile_id, last_read_at) values (p_vendor_order_id, auth.uid(), now())
  on conflict (vendor_order_id, profile_id) do update set last_read_at = excluded.last_read_at;
  return query select v_id, v_side;
end $$;
revoke execute on function public.send_order_message(uuid, text) from public, anon;
grant execute on function public.send_order_message(uuid, text) to authenticated;

create or replace function public.mark_conversation_read(p_vendor_order_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if app.conversation_side(p_vendor_order_id, auth.uid()) is null then return; end if;
  insert into order_message_reads (vendor_order_id, profile_id, last_read_at) values (p_vendor_order_id, auth.uid(), now())
  on conflict (vendor_order_id, profile_id) do update set last_read_at = excluded.last_read_at;
end $$;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- The signed-in person's conversations that have messages, newest first, with unread counts.
-- p_org limits it to one store's conversations (as a member); null means "as a customer".
create or replace function public.my_conversations(p_org uuid default null, p_limit int default 50)
returns table (vendor_order_id uuid, order_number text, store_name text, last_message_at timestamptz, unread int)
language sql stable security definer set search_path = public as $$
  select vo.id, o.order_number, org.display_name, max(m.created_at),
         count(*) filter (where m.author_profile_id <> auth.uid() and m.created_at > coalesce(r.last_read_at, '-infinity'))::int
  from vendor_orders vo
  join orders o on o.id = vo.order_id
  join organizations org on org.id = vo.organization_id
  join order_messages m on m.vendor_order_id = vo.id
  left join order_message_reads r on r.vendor_order_id = vo.id and r.profile_id = auth.uid()
  where case when p_org is null then o.customer_profile_id = auth.uid()
             else vo.organization_id = p_org and exists (select 1 from organization_members om where om.organization_id = p_org and om.profile_id = auth.uid()) end
  group by vo.id, o.order_number, org.display_name, r.last_read_at
  order by max(m.created_at) desc
  limit least(greatest(p_limit, 1), 200);
$$;
revoke execute on function public.my_conversations(uuid, int) from public, anon;
grant execute on function public.my_conversations(uuid, int) to authenticated;

-- Either side reports a conversation (threats, harassment, asked to pay outside the platform): staff get a case.
create or replace function public.report_conversation(p_vendor_order_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_side text := app.conversation_side(p_vendor_order_id, auth.uid());
begin
  if v_side is null then raise exception 'not_allowed'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  perform public.open_exception_once('messages', 'message_report', 'medium', 'Order conversation reported by the ' || v_side,
    'vendor_order', p_vendor_order_id::text,
    'Read the conversation on the order page. Contact the reported side; suspend accounts only under the platform rules.',
    jsonb_build_object('reason', left(trim(p_reason), 500), 'reported_by', v_side));
end $$;
revoke execute on function public.report_conversation(uuid, text) from public, anon;
grant execute on function public.report_conversation(uuid, text) to authenticated;
