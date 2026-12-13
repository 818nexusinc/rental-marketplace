-- 0050_account_closure_and_retention.sql
-- 1. Closing an account (spec §11, PRIVACY_MODEL.md): staff run one step once nothing is open.
--    It removes what we don't have to keep (name, phone, home address, team memberships),
--    hides the person's stores and listings, and closes the request and its case. Orders,
--    payments, ledger and verification outcomes stay (record keeping), now showing "Closed
--    account". The app then blocks the sign-in in Supabase Auth.
-- 2. Retention clean-up: each kind of data has a keep period, OFF until someone with authority
--    approves it (periods are proposals pending privacy/legal review). The hourly job only
--    removes data for approved kinds; staff can preview counts at any time.

alter table public.profiles add column closed_at timestamptz;

-- Why an account can't be closed yet (empty = it can).
create or replace function public.account_closure_blockers(p_profile uuid)
returns table (blocker text, n int)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'open_orders_as_customer', count(*)::int from orders o
      where o.customer_profile_id = p_profile and o.status not in ('completed', 'cancelled') and not o.is_demo
    union all
    select 'open_orders_at_own_store', count(*)::int from orders o join vendor_orders vo on vo.order_id = o.id
      join organization_members m on m.organization_id = vo.organization_id and m.profile_id = p_profile and m.role = 'owner'
      where o.status not in ('completed', 'cancelled') and not o.is_demo
    union all
    select 'deposits_held', count(*)::int from deposits d join vendor_orders vo on vo.id = d.vendor_order_id join orders o on o.id = vo.order_id
      where o.customer_profile_id = p_profile and d.status in ('authorized', 'reauthorization_needed')
    union all
    select 'store_payouts_due', count(*)::int from vendor_orders vo
      join organization_members m on m.organization_id = vo.organization_id and m.profile_id = p_profile and m.role = 'owner'
      join orders o on o.id = vo.order_id
      where o.status = 'completed' and not o.is_demo and public.vendor_amount_due(vo.id) > 0
        and not exists (select 1 from vendor_settlements s where s.vendor_order_id = vo.id)
  ) b (blocker, n) where b.n > 0;
$$;
revoke execute on function public.account_closure_blockers(uuid) from public, anon, authenticated;
grant execute on function public.account_closure_blockers(uuid) to service_role;

create or replace function public.close_account(p_staff uuid, p_request uuid, p_note text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare r privacy_requests%rowtype;
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('support', 'compliance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  select * into r from privacy_requests where id = p_request and kind = 'closure' for update;
  if not found then raise exception 'not_found'; end if;
  if r.status <> 'open' then raise exception 'not_open'; end if;
  if exists (select 1 from public.account_closure_blockers(r.profile_id)) then raise exception 'blocked'; end if;

  -- Stores the person owns are hidden with their listings; other memberships end.
  update products set status = 'archived' where organization_id in (
    select organization_id from organization_members where profile_id = r.profile_id and role = 'owner') and status <> 'archived';
  update organizations set status = 'suspended' where id in (
    select organization_id from organization_members where profile_id = r.profile_id and role = 'owner');
  delete from organization_members where profile_id = r.profile_id and role <> 'owner';
  delete from customer_home_addresses where profile_id = r.profile_id;
  delete from staff_roles where profile_id = r.profile_id;
  update profiles set display_name = 'Closed account', phone_e164 = null, is_platform_staff = false, closed_at = now() where id = r.profile_id;

  update privacy_requests set status = 'done', handled_by = p_staff, handled_at = now(), note = nullif(left(trim(coalesce(p_note, '')), 1000), '')
  where id = p_request;
  update exception_items set status = 'resolved', resolved_at = now()
  where related_type = 'profile' and related_id = r.profile_id::text and status in ('open', 'in_progress');
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action)
  values (p_staff, 'staff', 'profile', r.profile_id::text, 'account_closed');
  return r.profile_id;
end $$;
revoke execute on function public.close_account(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.close_account(uuid, uuid, text) to service_role;

-- Staff queue of closure requests with their blockers.
create or replace function public.staff_closure_requests(p_staff uuid)
returns table (id uuid, profile_id uuid, display_name text, reason text, status text, created_at timestamptz, blockers text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('support', 'compliance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  return query
    select r.id, r.profile_id, p.display_name, r.reason, r.status, r.created_at,
      coalesce((select array_agg(b.blocker || ' (' || b.n || ')') from public.account_closure_blockers(r.profile_id) b), '{}')
    from privacy_requests r join profiles p on p.id = r.profile_id
    where r.kind = 'closure' order by (r.status = 'open') desc, r.created_at desc limit 100;
end $$;
revoke execute on function public.staff_closure_requests(uuid) from public, anon, authenticated;
grant execute on function public.staff_closure_requests(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------

create table public.retention_policies (
  data_kind text primary key check (data_kind in ('email_messages', 'ai_listing_drafts', 'order_messages', 'housekeeping_runs')),
  keep_days int not null check (keep_days >= 30),
  enabled boolean not null default false,
  description text not null,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  constraint enabled_needs_approval check (not enabled or (approved_by is not null and approved_at is not null))
);
alter table public.retention_policies enable row level security;
create policy retention_policies_staff_read on public.retention_policies for select using (app.has_staff_role('{compliance,admin,super_admin}'));
grant select on public.retention_policies to authenticated;
grant select, update on public.retention_policies to service_role;

insert into public.retention_policies (data_kind, keep_days, description) values
  ('email_messages', 365, 'Log of emails sent (subject, recipient, status). Proposed: 1 year.'),
  ('ai_listing_drafts', 90, 'AI listing assistant usage log. Proposed: 90 days.'),
  ('order_messages', 730, 'Order conversations, counted from the order''s end. Proposed: 2 years; never while a case on the order is open.'),
  ('housekeeping_runs', 90, 'Scheduled job run log. Proposed: 90 days.');

-- Only a super admin turns a policy on or off, and the approval is recorded.
create or replace function public.set_retention_policy(p_staff uuid, p_kind text, p_keep_days int, p_enabled boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role = 'super_admin') then raise exception 'not_authorized'; end if;
  update retention_policies set keep_days = p_keep_days, enabled = p_enabled,
    approved_by = case when p_enabled then p_staff end, approved_at = case when p_enabled then now() end
  where data_kind = p_kind;
  if not found then raise exception 'not_found'; end if;
  insert into audit_events (actor_profile_id, actor_kind, entity_type, entity_id, action, after_state)
  values (p_staff, 'staff', 'retention_policy', p_kind, case when p_enabled then 'enabled' else 'disabled' end, jsonb_build_object('keep_days', p_keep_days));
end $$;
revoke execute on function public.set_retention_policy(uuid, text, int, boolean) from public, anon, authenticated;
grant execute on function public.set_retention_policy(uuid, text, int, boolean) to service_role;

-- What each policy would remove now; with p_apply, removes it for enabled kinds only.
create or replace function public.run_retention(p_apply boolean)
returns table (data_kind text, enabled boolean, due int, removed int)
language plpgsql security definer set search_path = public as $$
declare p record; v_due int; v_removed int;
begin
  for p in select * from retention_policies order by data_kind loop
    v_removed := 0;
    if p.data_kind = 'email_messages' then
      select count(*) into v_due from email_messages where created_at < now() - make_interval(days => p.keep_days);
      if p_apply and p.enabled then delete from email_messages where created_at < now() - make_interval(days => p.keep_days); get diagnostics v_removed = row_count; end if;
    elsif p.data_kind = 'ai_listing_drafts' then
      select count(*) into v_due from ai_listing_drafts where created_at < now() - make_interval(days => p.keep_days);
      if p_apply and p.enabled then delete from ai_listing_drafts where created_at < now() - make_interval(days => p.keep_days); get diagnostics v_removed = row_count; end if;
    elsif p.data_kind = 'housekeeping_runs' then
      select count(*) into v_due from housekeeping_runs where started_at < now() - make_interval(days => p.keep_days);
      if p_apply and p.enabled then delete from housekeeping_runs where started_at < now() - make_interval(days => p.keep_days); get diagnostics v_removed = row_count; end if;
    elsif p.data_kind = 'order_messages' then
      create temp table if not exists _ret_vo (id uuid primary key) on commit drop;
      truncate _ret_vo;
      insert into _ret_vo
        select vo.id from vendor_orders vo join orders o on o.id = vo.order_id
        where o.status in ('completed', 'cancelled') and o.updated_at < now() - make_interval(days => p.keep_days)
          and not exists (select 1 from exception_items e where e.status in ('open', 'in_progress')
                          and ((e.related_type = 'order' and e.related_id = o.id::text) or (e.related_type = 'order_conversation' and e.related_id = vo.id::text)));
      select count(*) into v_due from order_messages m where m.vendor_order_id in (select id from _ret_vo);
      if p_apply and p.enabled then
        delete from order_message_reads where vendor_order_id in (select id from _ret_vo);
        delete from order_messages where vendor_order_id in (select id from _ret_vo); get diagnostics v_removed = row_count;
      end if;
    end if;
    data_kind := p.data_kind; enabled := p.enabled; due := v_due; removed := v_removed;
    return next;
  end loop;
end $$;
revoke execute on function public.run_retention(boolean) from public, anon, authenticated;
grant execute on function public.run_retention(boolean) to service_role;
