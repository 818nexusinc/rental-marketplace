-- 0026_listing_assistant.sql
-- Log of AI listing drafts: one row per request, for the daily limit and cost tracking.
-- The draft itself is not stored; the vendor reviews and edits it in the form.

create table if not exists public.ai_listing_drafts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  model text not null,
  photo_count int not null default 0,
  status text not null check (status in ('ok', 'refused', 'failed')),
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index if not exists ai_listing_drafts_profile_idx on public.ai_listing_drafts (profile_id, created_at desc);

alter table public.ai_listing_drafts enable row level security;
drop policy if exists ai_listing_drafts_staff_read on public.ai_listing_drafts;
create policy ai_listing_drafts_staff_read on public.ai_listing_drafts for select
  using (app.has_staff_role('{admin,super_admin,finance}'));
-- Written by server code (service role) only.
