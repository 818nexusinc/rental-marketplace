-- Customer reviews of stores (Trust Passport "Customer reviews", spec §16 and §38).
-- One review per completed order with that store, by its customer, within 60 days of completion.
-- The store can answer once, and can report a review; staff can hide one, with a reason, and
-- the hiding is recorded. Reviews never change prices, eligibility or payouts.

create table public.store_reviews (
  id uuid primary key default gen_random_uuid(),
  vendor_order_id uuid not null unique references public.vendor_orders (id),
  organization_id uuid not null references public.organizations (id),
  author_profile_id uuid not null references public.profiles (id),
  rating smallint not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 2000),
  item_title text not null default '',
  status text not null default 'published' check (status in ('published', 'hidden')),
  vendor_reply text check (char_length(vendor_reply) <= 1000),
  vendor_replied_at timestamptz,
  reported_at timestamptz,
  report_reason text check (char_length(report_reason) <= 500),
  hidden_reason text check (char_length(hidden_reason) <= 500),
  hidden_by uuid references public.profiles (id),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index store_reviews_org_idx on public.store_reviews (organization_id, created_at desc) where status = 'published';

alter table public.store_reviews enable row level security;
-- Authors read their own; store members read their store's; staff read all. The public reads
-- through the functions below, which leave out hidden reviews and the author's identity.
create policy store_reviews_author_read on public.store_reviews for select using (author_profile_id = auth.uid());
create policy store_reviews_member_read on public.store_reviews for select
  using (exists (select 1 from organization_members m where m.organization_id = store_reviews.organization_id and m.profile_id = auth.uid()));
create policy store_reviews_staff_read on public.store_reviews for select using (app.has_staff_role('{support,compliance,admin,super_admin}'));
grant select on public.store_reviews to authenticated;
grant select, insert, update on public.store_reviews to service_role;

-- "Dolly Ilelaboye" -> "Dolly I." ; empty -> null (shown as "A customer").
create or replace function app.short_name(p text) returns text
language sql immutable as $$
  select case
    when coalesce(trim(p), '') = '' then null
    when position(' ' in trim(p)) = 0 then left(trim(p), 30)
    else left(split_part(trim(p), ' ', 1), 30) || ' ' || upper(left(regexp_replace(trim(p), '^.*\s', ''), 1)) || '.'
  end;
$$;

-- When the order with this store was completed (item back or handed over), or null.
create or replace function app.vendor_order_completed_at(p_vendor_order_id uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(h.created_at)
  from order_items oi
  left join rental_bookings rb on rb.order_item_id = oi.id
  left join sale_fulfilments sf on sf.order_item_id = oi.id
  join order_status_history h on (h.subject_type = 'rental_booking' and h.subject_id = rb.id and h.to_status in ('returned', 'completed'))
                              or (h.subject_type = 'sale_fulfilment' and h.subject_id = sf.id and h.to_status = 'completed')
  where oi.vendor_order_id = p_vendor_order_id
    and (rb.status in ('returned', 'completed', 'disputed') or sf.status = 'completed');
$$;

-- Can the signed-in customer review this order? Returns the reason when not.
create or replace function public.review_eligibility(p_order_id uuid)
returns table (can_review boolean, reason text, vendor_order_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v record;
  v_done timestamptz;
begin
  select o.customer_profile_id, vo.id as vo_id into v
  from orders o join vendor_orders vo on vo.order_id = o.id where o.id = p_order_id limit 1;
  if v.vo_id is null or v.customer_profile_id is distinct from auth.uid() then
    return query select false, 'not_your_order', null::uuid; return;
  end if;
  if exists (select 1 from store_reviews r where r.vendor_order_id = v.vo_id) then
    return query select false, 'already_reviewed', v.vo_id; return;
  end if;
  v_done := app.vendor_order_completed_at(v.vo_id);
  if v_done is null then return query select false, 'not_completed', v.vo_id; return; end if;
  if v_done < now() - interval '60 days' then return query select false, 'too_late', v.vo_id; return; end if;
  return query select true, null::text, v.vo_id;
end $$;
revoke execute on function public.review_eligibility(uuid) from public, anon;
grant execute on function public.review_eligibility(uuid) to authenticated;

create or replace function public.submit_store_review(p_order_id uuid, p_rating int, p_body text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_id uuid;
begin
  select * into e from public.review_eligibility(p_order_id);
  if not e.can_review then raise exception '%', e.reason; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'invalid_rating'; end if;
  if char_length(coalesce(p_body, '')) > 2000 then raise exception 'too_long'; end if;
  insert into store_reviews (vendor_order_id, organization_id, author_profile_id, rating, body, item_title)
  select vo.id, vo.organization_id, auth.uid(), p_rating, trim(coalesce(p_body, '')),
         coalesce((select oi.price_snapshot ->> 'title' from order_items oi where oi.vendor_order_id = vo.id limit 1), '')
  from vendor_orders vo where vo.id = e.vendor_order_id
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.submit_store_review(uuid, int, text) from public, anon;
grant execute on function public.submit_store_review(uuid, int, text) to authenticated;

-- The store's one public answer (owner or manager).
create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_reply), '') = '' then raise exception 'reply_required'; end if;
  if char_length(p_reply) > 1000 then raise exception 'too_long'; end if;
  update store_reviews r set vendor_reply = trim(p_reply), vendor_replied_at = now()
  where r.id = p_review_id and r.vendor_reply is null
    and exists (select 1 from organization_members m where m.organization_id = r.organization_id and m.profile_id = auth.uid() and m.role in ('owner', 'manager'));
  if not found then raise exception 'not_allowed'; end if;
end $$;
revoke execute on function public.reply_to_review(uuid, text) from public, anon;
grant execute on function public.reply_to_review(uuid, text) to authenticated;

-- A store member reports a review (abuse, private details, not a real customer): staff get a case.
create or replace function public.report_review(p_review_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  select r.id, r.organization_id, r.status into v from store_reviews r where r.id = p_review_id
    and exists (select 1 from organization_members m where m.organization_id = r.organization_id and m.profile_id = auth.uid());
  if v.id is null then raise exception 'not_allowed'; end if;
  update store_reviews set reported_at = now(), report_reason = left(trim(p_reason), 500) where id = p_review_id;
  perform public.open_exception_once('reviews', 'review_report', 'low', 'Review reported by the store', 'store_review', p_review_id::text,
    'Read the review and the store''s reason. Hide it only if it breaks the review rules (abuse, private details, not about a real order).',
    jsonb_build_object('reason', left(trim(p_reason), 500)));
end $$;
revoke execute on function public.report_review(uuid, text) from public, anon;
grant execute on function public.report_review(uuid, text) to authenticated;

-- Staff hide or restore a review, with a reason (server-side, role checked here).
create or replace function public.moderate_review(p_review_id uuid, p_staff uuid, p_hide boolean, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles s where s.profile_id = p_staff and s.role in ('support', 'compliance', 'admin', 'super_admin'))
    then raise exception 'not_authorized'; end if;
  if p_hide and coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  update store_reviews set
    status = case when p_hide then 'hidden' else 'published' end,
    hidden_reason = case when p_hide then left(trim(p_reason), 500) end,
    hidden_by = case when p_hide then p_staff end,
    hidden_at = case when p_hide then now() end
  where id = p_review_id;
  if not found then raise exception 'not_found'; end if;
  update exception_items set status = 'resolved', resolved_at = now()
  where related_type = 'store_review' and related_id = p_review_id::text and status in ('open', 'in_progress');
end $$;
revoke execute on function public.moderate_review(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.moderate_review(uuid, uuid, boolean, text) to service_role;

-- Public: a store's rating, by handle or by one of its listings.
create or replace function public.store_rating(p_handle text default null, p_share_code text default null)
returns table (review_count int, average_rating numeric)
language sql stable security definer set search_path = public as $$
  select count(*)::int, round(avg(r.rating)::numeric, 1)
  from store_reviews r
  where r.status = 'published' and r.organization_id = coalesce(
    (select o.id from organizations o where p_handle is not null and o.handle = p_handle and o.status = 'active'),
    (select p.organization_id from products p where p_share_code is not null and p.share_code = p_share_code and p.status = 'published'));
$$;
grant execute on function public.store_rating(text, text) to anon, authenticated;

-- Public: the newest published reviews of a store, without the author's identity.
create or replace function public.store_reviews_public(p_handle text, p_limit int default 20, p_offset int default 0)
returns table (id uuid, rating smallint, body text, item_title text, author text, created_at timestamptz, vendor_reply text, vendor_replied_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.rating, r.body, r.item_title, app.short_name(p.display_name), r.created_at, r.vendor_reply, r.vendor_replied_at
  from store_reviews r join organizations o on o.id = r.organization_id and o.status = 'active'
  left join profiles p on p.id = r.author_profile_id
  where o.handle = p_handle and r.status = 'published'
  order by r.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
$$;
grant execute on function public.store_reviews_public(text, int, int) to anon, authenticated;
