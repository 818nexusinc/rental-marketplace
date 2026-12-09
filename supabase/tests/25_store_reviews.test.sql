-- Store reviews: only the customer of a completed order, once, within 60 days; store replies
-- once and can report; staff hide with a reason; the public sees no hidden review or identity.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0e9', 'reviewer@example.test');
update profiles set display_name = 'Robin Reviewer' where id = '00000000-0000-0000-0000-00000000c0e9';

create temp table rv (k text primary key, v text);
grant all on rv to authenticated, service_role, anon;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Folding chairs', '', 'good', null, null,
    array[v_org || '/chairs.webp'], null, '{"sale_price_cents": 0}', 2, true);
  insert into rv values ('code', r.share_code);
end $$;
reset role;

set role service_role;
do $$
declare a record;
begin
  select * into a from public.claim_giveaway('00000000-0000-0000-0000-00000000c0e9', (select v from rv where k = 'code'), '{"title":"Folding chairs","kind":"giveaway"}');
  insert into rv values ('order', a.order_id),
    ('fulfilment', (select sf.id from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = a.order_id));
end $$;
reset role;

-- Not yet completed: no review.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0e9', false);
do $$
declare e record;
begin
  select * into e from public.review_eligibility((select v::uuid from rv where k = 'order'));
  assert not e.can_review and e.reason = 'not_completed', format('%s', e);
  begin
    perform public.submit_store_review((select v::uuid from rv where k = 'order'), 5, 'Great');
    assert false, 'review before completion';
  exception when others then assert sqlerrm = 'not_completed', sqlerrm;
  end;
end $$;
reset role;

set role service_role;
do $$ begin
  perform public.complete_sale_pickup((select v::uuid from rv where k = 'fulfilment'), '00000000-0000-0000-0000-00000000c0d1');
end $$;
reset role;

-- Someone else can't review it; the customer can, once.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select reason from public.review_eligibility((select v::uuid from rv where k = 'order'))) = 'not_your_order', 'stranger';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0e9', false);
do $$
declare v_id uuid;
begin
  begin
    perform public.submit_store_review((select v::uuid from rv where k = 'order'), 6, '');
    assert false, 'rating 1-5';
  exception when others then assert sqlerrm = 'invalid_rating', sqlerrm;
  end;
  v_id := public.submit_store_review((select v::uuid from rv where k = 'order'), 4, '  Friendly, chairs as described.  ');
  insert into rv values ('review', v_id);
  assert (select body from store_reviews where id = v_id) = 'Friendly, chairs as described.', 'trimmed, author can read it';
  assert (select item_title from store_reviews where id = v_id) = 'Folding chairs', 'item title kept';
  begin
    perform public.submit_store_review((select v::uuid from rv where k = 'order'), 5, 'again');
    assert false, 'once per order';
  exception when others then assert sqlerrm = 'already_reviewed', sqlerrm;
  end;
  -- Authors can't edit directly.
  update store_reviews set rating = 5 where id = v_id;
  assert (select rating from store_reviews where id = v_id) = 4, 'no direct edits';
end $$;
reset role;

-- Public: rating and list, author as "Robin R.", no ids of people.
set role anon;
do $$
declare s record; p record;
begin
  select * into s from public.store_rating('moncton-tents');
  assert s.review_count >= 1, format('count %s', s);
  select * into s from public.store_rating(null, (select v from rv where k = 'code'));
  assert s.review_count >= 1, 'by listing';
  select * into p from public.store_reviews_public('moncton-tents') where id = (select v::uuid from rv where k = 'review');
  assert p.author = 'Robin R.' and p.rating = 4, format('%s', p);
end $$;
do $$ begin
  perform 1 from store_reviews;
  assert false, 'anon cannot read the table';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Store replies once; a customer can't reply; the store reports it.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0e9', false);
do $$ begin
  perform public.reply_to_review((select v::uuid from rv where k = 'review'), 'Thanks!');
  assert false, 'customer cannot reply';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$ begin
  perform public.reply_to_review((select v::uuid from rv where k = 'review'), 'Thanks for coming by!');
  begin
    perform public.reply_to_review((select v::uuid from rv where k = 'review'), 'Again');
    assert false, 'one reply';
  exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
  end;
  perform public.report_review((select v::uuid from rv where k = 'review'), 'Testing the report button');
  assert (select count(*) from store_reviews where id = (select v::uuid from rv where k = 'review')) = 1, 'store member reads it';
end $$;
reset role;
do $$ begin
  assert exists (select 1 from exception_items where related_type = 'store_review' and related_id = (select v from rv where k = 'review') and status = 'open'), 'case opened';
end $$;

-- Staff hide it (reason required); it disappears from public view; case resolved; restore works.
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-00000000c0e9', 'support') on conflict do nothing;
set role service_role;
do $$
declare v_id uuid := (select v::uuid from rv where k = 'review');
begin
  begin
    perform public.moderate_review(v_id, '00000000-0000-0000-0000-00000000c0d2', true, 'x');
    assert false, 'non-staff';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.moderate_review(v_id, '00000000-0000-0000-0000-00000000c0e9', true, ' ');
    assert false, 'reason';
  exception when others then assert sqlerrm = 'reason_required', sqlerrm;
  end;
  perform public.moderate_review(v_id, '00000000-0000-0000-0000-00000000c0e9', true, 'Test of hiding');
  assert not exists (select 1 from public.store_reviews_public('moncton-tents') where id = v_id), 'hidden from public';
  assert not exists (select 1 from exception_items where related_type = 'store_review' and related_id = v_id::text and status = 'open'), 'case resolved';
  perform public.moderate_review(v_id, '00000000-0000-0000-0000-00000000c0e9', false, null);
  assert exists (select 1 from public.store_reviews_public('moncton-tents') where id = v_id), 'restored';
end $$;
reset role;
delete from staff_roles where profile_id = '00000000-0000-0000-0000-00000000c0e9';

select 'store review invariants passed';
