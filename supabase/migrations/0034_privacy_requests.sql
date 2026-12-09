-- Privacy self-service (spec §100, Canadian privacy law: access and deletion requests).
-- People can download a copy of their data (each download is logged) and ask to close their
-- account. Closing is handled by staff, because order, payment and tax records must be kept
-- for legal reasons; the retention rules in docs/PRIVACY_MODEL.md still need a privacy review.

create table public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('export', 'closure')),
  reason text check (char_length(reason) <= 1000),
  status text not null default 'open' check (status in ('open', 'done', 'declined')),
  handled_by uuid references public.profiles (id),
  handled_at timestamptz,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index privacy_requests_profile_idx on public.privacy_requests (profile_id, created_at desc);
create unique index privacy_requests_one_open_closure on public.privacy_requests (profile_id) where kind = 'closure' and status = 'open';

alter table public.privacy_requests enable row level security;
create policy privacy_requests_own on public.privacy_requests for select using (profile_id = auth.uid());
create policy privacy_requests_staff on public.privacy_requests for select using (app.has_staff_role('{support,compliance,admin,super_admin}'));
revoke all on public.privacy_requests from public, anon, authenticated;
grant select on public.privacy_requests to authenticated;
grant select, insert, update on public.privacy_requests to service_role;

-- Logs a download of the person's data; at most 5 a day.
create or replace function public.log_data_export()
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if (select count(*) from privacy_requests where profile_id = auth.uid() and kind = 'export' and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_exports';
  end if;
  insert into privacy_requests (profile_id, kind, status, handled_at) values (auth.uid(), 'export', 'done', now());
end $$;
revoke execute on function public.log_data_export() from public, anon;
grant execute on function public.log_data_export() to authenticated;

-- Asks staff to close the account. One open request at a time; staff get a case.
create or replace function public.request_account_closure(p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from privacy_requests where profile_id = auth.uid() and kind = 'closure' and status = 'open') then
    raise exception 'already_requested';
  end if;
  insert into privacy_requests (profile_id, kind, reason) values (auth.uid(), 'closure', nullif(left(trim(coalesce(p_reason, '')), 1000), ''));
  perform public.open_exception_once('privacy', 'account_closure', 'medium', 'Account closure requested', 'profile', auth.uid()::text,
    'Check for open orders, deposits, payouts or cases. Then close the account and remove what we don''t have to keep (see docs/PRIVACY_MODEL.md). Reply within 30 days.',
    jsonb_build_object('open_orders', (select count(*) from orders o where o.customer_profile_id = auth.uid() and o.status not in ('completed', 'cancelled')),
                       'store_member', exists (select 1 from organization_members m where m.profile_id = auth.uid())),
    now() + interval '30 days');
end $$;
revoke execute on function public.request_account_closure(text) from public, anon;
grant execute on function public.request_account_closure(text) to authenticated;

-- The person withdraws their closure request.
create or replace function public.withdraw_account_closure()
returns void
language plpgsql security definer set search_path = public as $$
begin
  update privacy_requests set status = 'declined', handled_at = now(), note = 'Withdrawn by the account holder'
  where profile_id = auth.uid() and kind = 'closure' and status = 'open';
  update exception_items set status = 'dismissed', resolved_at = now()
  where related_type = 'profile' and related_id = auth.uid()::text and evidence ->> 'kind' = 'account_closure' and status in ('open', 'in_progress');
end $$;
revoke execute on function public.withdraw_account_closure() from public, anon;
grant execute on function public.withdraw_account_closure() to authenticated;
