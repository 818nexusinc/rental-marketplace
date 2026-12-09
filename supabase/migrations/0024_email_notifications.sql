-- 0024_email_notifications.sql
-- Transactional email log. Every notification the app decides to send is written here first,
-- once per dedupe key, so a webhook retry or a page reload never emails twice. The row records
-- what happened: sent, held (test mode, recipient not on the test list), skipped (email off) or
-- failed. Server code (service role) writes it; staff can read it.

create table if not exists public.email_messages (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  template text not null,
  to_profile_id uuid references public.profiles (id) on delete set null,
  to_email text not null,
  locale text not null default 'en-CA' check (locale in ('en-CA', 'fr-CA')),
  subject text not null,
  related_type text,
  related_id uuid,
  status text not null default 'queued' check (status in ('queued', 'sent', 'held', 'skipped', 'failed')),
  provider_message_id text,
  error text,
  attempts int not null default 0,
  is_sandbox boolean not null default true,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists email_messages_recent_idx on public.email_messages (created_at desc);
create index if not exists email_messages_related_idx on public.email_messages (related_type, related_id);

alter table public.email_messages enable row level security;
drop policy if exists email_messages_staff_read on public.email_messages;
create policy email_messages_staff_read on public.email_messages for select
  using (app.has_staff_role('{support,admin,super_admin}'));

-- Email addresses live in auth.users, which the API doesn't expose. These return only what an
-- email needs, for server code only.
create or replace function public.email_recipient(p_profile uuid)
returns table (profile_id uuid, email text, display_name text, locale text)
language sql stable security definer set search_path = public, auth as $$
  select p.id, u.email::text, p.display_name, p.preferred_locale
  from profiles p join auth.users u on u.id = p.id
  where p.id = p_profile and u.email is not null;
$$;

-- The store's owners and managers: the people who handle its orders.
create or replace function public.store_email_recipients(p_org uuid)
returns table (profile_id uuid, email text, display_name text, locale text)
language sql stable security definer set search_path = public, auth as $$
  select p.id, u.email::text, p.display_name, p.preferred_locale
  from organization_members m
  join profiles p on p.id = m.profile_id
  join auth.users u on u.id = p.id
  where m.organization_id = p_org and m.role in ('owner', 'manager') and u.email is not null;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.email_recipient(uuid)', 'public.store_email_recipients(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
