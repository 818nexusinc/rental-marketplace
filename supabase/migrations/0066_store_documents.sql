-- 0066_store_documents.sql
-- Business licences, permits and registrations a store can upload for staff to check
-- (2026-12-13 feature build). Like insurance certificates (0023): private bucket, server-only
-- uploads with a file hash, staff approve or reject, and an approved unexpired document shows as
-- "verified" on the store's page. It records that the store holds the document; it's not legal
-- or regulatory advice and the platform doesn't vouch for the store's compliance.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('store-documents', 'store-documents', false, 3145728, '{application/pdf,image/webp,image/jpeg,image/png}')
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table public.store_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('business_licence', 'permit', 'registration', 'other')),
  title text not null check (length(title) between 2 and 120),
  number text check (length(number) <= 60),
  issued_by text check (length(issued_by) <= 120),
  expires_on date,
  document_path text not null,
  document_sha256 text not null,
  submitted_by uuid references public.profiles (id),
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected', 'expired')),
  review_note text check (length(review_note) <= 500),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index store_documents_pending on public.store_documents (created_at) where review_status = 'pending';
alter table public.store_documents enable row level security;
create policy store_documents_read on public.store_documents for select
  using (app.is_org_member(organization_id) or app.has_staff_role('{support,compliance,admin,super_admin}'));
revoke insert, update, delete on public.store_documents from anon, authenticated;
revoke all on public.store_documents from anon;

-- Staff decision (server checks the staff role too).
create or replace function public.review_store_document(p_id uuid, p_staff uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_decision not in ('approved', 'rejected') then raise exception 'invalid_decision'; end if;
  if not exists (select 1 from staff_roles where profile_id = p_staff and role in ('support', 'compliance', 'admin', 'super_admin')) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  update store_documents set review_status = p_decision, review_note = nullif(trim(p_note), ''), reviewed_by = p_staff, reviewed_at = now()
  where id = p_id and review_status = 'pending';
  if not found then raise exception 'already_reviewed'; end if;
  insert into audit_events (actor_profile_id, actor_kind, organization_id, entity_type, entity_id, action, after_state)
  select p_staff, 'staff', organization_id, 'store_document', p_id::text, 'document_' || p_decision, jsonb_build_object('kind', kind) from store_documents where id = p_id;
end $$;
revoke all on function public.review_store_document(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_store_document(uuid, uuid, text, text) to service_role;

-- Public: kinds of document verified for a store (approved, not expired).
create or replace function public.store_verified_documents(p_handle text) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct d.kind), '{}') from store_documents d join organizations o on o.id = d.organization_id
  where o.handle = p_handle and o.status = 'active' and d.review_status = 'approved' and (d.expires_on is null or d.expires_on >= current_date)
$$;
grant execute on function public.store_verified_documents(text) to anon, authenticated, service_role;
create or replace function public.schema_version() returns int language sql immutable as $$ select 66 $$;
