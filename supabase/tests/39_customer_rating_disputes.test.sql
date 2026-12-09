-- Rating disputes: the rated customer disputes once (staff case); staff hide or restore;
-- hidden ratings leave the averages but the customer still sees them, marked hidden.
\set ON_ERROR_STOP on

create temp table rd (k text primary key, v text);
grant all on rd to authenticated, service_role;
insert into rd select 'rating', id::text from customer_ratings where customer_profile_id = '00000000-0000-0000-0000-0000000ca7e1' limit 1;

-- Someone else can't dispute it.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  perform public.dispute_customer_rating((select v::uuid from rd where k = 'rating'), 'not me');
  assert false, 'stranger';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;

-- The customer disputes once, with a reason.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ca7e1', false);
do $$
declare v_id uuid := (select v::uuid from rd where k = 'rating'); r record;
begin
  begin
    perform public.dispute_customer_rating(v_id, '  ');
    assert false, 'reason';
  exception when others then assert sqlerrm = 'reason_required', sqlerrm;
  end;
  perform public.dispute_customer_rating(v_id, 'I returned it early and clean.');
  begin
    perform public.dispute_customer_rating(v_id, 'again');
    assert false, 'twice';
  exception when others then assert sqlerrm = 'already_disputed', sqlerrm;
  end;
  select * into r from public.my_customer_ratings() where id = v_id;
  assert r.disputed_at is not null and not r.hidden, format('%s', r);
  -- Customers can't read the moderation table directly.
  assert (select count(*) from customer_rating_moderation) = 0, 'no direct read';
end $$;
reset role;

do $$ begin
  assert exists (select 1 from exception_items where related_type = 'customer_rating' and related_id = (select v from rd where k = 'rating') and status = 'open'), 'case opened';
end $$;

-- Staff hide it: averages drop it, the customer sees it marked hidden, the case closes; restore works.
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-00000000c0e9', 'support') on conflict do nothing;
set role service_role;
do $$
declare v_id uuid := (select v::uuid from rd where k = 'rating'); n int;
begin
  begin
    perform public.moderate_customer_rating(v_id, '00000000-0000-0000-0000-00000000c0d2', true, 'x');
    assert false, 'non-staff';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  select count(*) into n from public.staff_customer_ratings('00000000-0000-0000-0000-00000000c0e9') where id = v_id and disputed_at is not null;
  assert n = 1, 'staff queue shows the dispute';
  assert (select count(*) from public.staff_customer_ratings('00000000-0000-0000-0000-00000000c0d2')) = 0, 'queue is staff only';
  perform public.moderate_customer_rating(v_id, '00000000-0000-0000-0000-00000000c0e9', true, 'Personal remarks, not about the order');
  assert not exists (select 1 from exception_items where related_type = 'customer_rating' and related_id = v_id::text and status = 'open'), 'case resolved';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ca7e1', false);
do $$
declare r record;
begin
  assert (select rating_count from public.my_passport()) = 0, 'hidden left out of my count';
  select * into r from public.my_customer_ratings() where id = (select v::uuid from rd where k = 'rating');
  assert r.hidden and r.hidden_reason = 'Personal remarks, not about the order', format('%s', r);
end $$;
reset role;

set role service_role;
do $$ begin
  perform public.moderate_customer_rating((select v::uuid from rd where k = 'rating'), '00000000-0000-0000-0000-00000000c0e9', false, null);
end $$;
reset role;
set role authenticated;
do $$ begin
  assert (select rating_count from public.my_passport()) = 1, 'restored';
end $$;
reset role;

set role authenticated;
do $$ begin
  perform public.moderate_customer_rating((select v::uuid from rd where k = 'rating'), '00000000-0000-0000-0000-00000000c0e9', true, 'x');
  assert false, 'authenticated cannot moderate';
exception when insufficient_privilege then null;
end $$;
reset role;
delete from staff_roles where profile_id = '00000000-0000-0000-0000-00000000c0e9';

\echo 'customer rating dispute invariants passed'
