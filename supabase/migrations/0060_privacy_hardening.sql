-- 0060_privacy_hardening.sql
-- Keeping people's private details private (founder request 2026-12-10).
--
-- 1. Browsers (anon / authenticated keys) can no longer write profiles or organizations directly.
--    Every change already goes through checked functions (set_preferred_locale,
--    update_store_details, set_store_logo, ...) or the server; direct writes let a person edit
--    fields like their own phone number or closed_at, and store owners edit payout fields.
-- 2. A store's registered legal name (for a sole proprietor, usually their own name), its creator's account
--    id and its Stripe account id are no longer readable with the public key. The app reads them
--    only on the server.
--    NOTE for future migrations: organizations now uses column grants. A new column is NOT
--    readable by anon/authenticated until granted; grant it if it is meant to be public.
--    supabase/tests/55_privacy_hardening.test.sql fails if a column is in neither list.
-- 3. Delivery and billing addresses copied onto orders can be reduced to city, province and the
--    first three postal characters once the order is closed and nothing is open on it. This is a
--    retention policy like the others: off until a super admin approves the period.

-- 1 + 2 ---------------------------------------------------------------------------------------

revoke insert, update, delete on public.profiles from anon, authenticated;
revoke select on public.profiles from anon; -- rows were already invisible to anon (RLS)

revoke insert, update, delete on public.organizations from anon, authenticated;
revoke select on public.organizations from anon, authenticated;
revoke select (legal_name, created_by, stripe_account_id) on public.organizations from anon, authenticated; -- column grants survive a table revoke
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'organizations'
    and column_name not in ('legal_name', 'created_by', 'stripe_account_id');
  execute format('grant select (%s) on public.organizations to anon, authenticated', cols);
end $$;

-- Signed-out visitors never need tables holding people's details, orders or money (RLS already
-- returns no rows; this removes the access itself).
do $$
declare t text;
begin
  foreach t in array array['addresses', 'address_snapshots', 'customer_home_addresses', 'orders', 'vendor_orders', 'order_items',
    'payments', 'order_messages', 'order_message_reads', 'conversation_reports', 'customer_ratings', 'privacy_requests',
    'blocked_text_attempts', 'staff_roles', 'audit_events', 'carts', 'cart_items', 'rental_quotes', 'sale_return_requests',
    'shipments', 'shipment_events', 'bookings', 'deposits', 'claims', 'inspections', 'inspection_photos', 'organization_members',
    'store_invitations', 'identity_verifications', 'notifications', 'email_messages', 'ai_runs', 'ai_proposals', 'ai_listing_drafts',
    'exception_items', 'ledger_transactions', 'ledger_entries', 'payouts', 'refunds', 'share_events']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon', t);
    end if;
  end loop;
end $$;

-- 3 -------------------------------------------------------------------------------------------

alter table public.retention_policies drop constraint retention_policies_data_kind_check;
alter table public.retention_policies add constraint retention_policies_data_kind_check
  check (data_kind in ('email_messages', 'ai_listing_drafts', 'order_messages', 'housekeeping_runs', 'order_addresses'));

insert into public.retention_policies (data_kind, keep_days, description) values
  ('order_addresses', 120,
   'Street addresses on closed orders (delivery and billing). Afterwards only city, province and the first three postal characters stay. Proposed: 120 days, so card disputes (up to about 120 days) still have the address; never while a case on the order is open.')
on conflict (data_kind) do nothing;

-- Address copies stay append-only, except for this one reduction done by run_retention.
create or replace function app.guard_address_snapshot() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and current_setting('app.redacting_addresses', true) = 'on'
     and new.id = old.id and new.source_address_id is not distinct from old.source_address_id
     and new.created_at = old.created_at and new.location is null and (new.data ->> 'redacted') = 'true' then
    return new;
  end if;
  raise exception 'append_only' using errcode = '42501', detail = 'address_snapshots';
end $$;

drop trigger if exists address_snapshots_append_only on public.address_snapshots;
create trigger address_snapshots_append_only before update or delete on public.address_snapshots
  for each row execute function app.guard_address_snapshot();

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
    elsif p.data_kind = 'order_addresses' then
      create temp table if not exists _ret_addr (id uuid primary key) on commit drop;
      truncate _ret_addr;
      insert into _ret_addr
        select distinct s.id from orders o
        left join vendor_orders vo on vo.order_id = o.id
        join address_snapshots s on s.id in (o.billing_address_snapshot_id, vo.delivery_address_snapshot_id)
        where o.status in ('completed', 'cancelled') and o.updated_at < now() - make_interval(days => p.keep_days)
          and coalesce(s.data ->> 'redacted', 'false') <> 'true'
          and not exists (select 1 from exception_items e where e.status in ('open', 'in_progress')
                          and ((e.related_type = 'order' and e.related_id = o.id::text)
                               or (e.related_type in ('order_conversation', 'vendor_order') and e.related_id = vo.id::text)))
          -- the same copy on a newer order that isn't closed yet stays whole
          and not exists (select 1 from orders o2 left join vendor_orders vo2 on vo2.order_id = o2.id
                          where s.id in (o2.billing_address_snapshot_id, vo2.delivery_address_snapshot_id)
                            and (o2.status not in ('completed', 'cancelled') or o2.updated_at >= now() - make_interval(days => p.keep_days)));
      select count(*) into v_due from _ret_addr;
      if p_apply and p.enabled then
        perform set_config('app.redacting_addresses', 'on', true);
        update address_snapshots s
          set data = jsonb_build_object('redacted', true, 'city', s.data ->> 'city', 'province', s.data ->> 'province',
                                        'postal_prefix', left(upper(replace(coalesce(s.data ->> 'postal_code', ''), ' ', '')), 3),
                                        'country', coalesce(s.data ->> 'country', 'CA')),
              location = null
          where s.id in (select id from _ret_addr);
        get diagnostics v_removed = row_count;
        perform set_config('app.redacting_addresses', 'off', true);
      end if;
    end if;
    data_kind := p.data_kind; enabled := p.enabled; due := v_due; removed := v_removed;
    return next;
  end loop;
end $$;
revoke execute on function public.run_retention(boolean) from public, anon, authenticated;
grant execute on function public.run_retention(boolean) to service_role;
