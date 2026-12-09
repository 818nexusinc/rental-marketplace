-- Risk reviews: signals from order history, assessments recorded, one case per customer and
-- listing, staff approval for 7 days, only staff can approve, nothing callable by users.
\set ON_ERROR_STOP on

create temp table rk (k text primary key, v text);
grant all on rk to authenticated, service_role, anon;
insert into rk values ('code', (select share_code from products where title = 'Cooler box' limit 1));

-- Users can't call the service functions.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0ea', false);
do $$ begin
  begin
    perform public.risk_approved('00000000-0000-0000-0000-00000000c0ea', (select v from rk where k = 'code'));
    assert false, 'users cannot call';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role service_role;
do $$
declare s record; v_case uuid;
begin
  select * into s from public.customer_risk_signals('00000000-0000-0000-0000-00000000c0ea');
  assert s.account_age_days >= 0 and s.orders_last_24h >= 1 and s.late_returns = 0 and s.problem_returns = 0, format('%s', s);
  perform public.record_risk_assessment('00000000-0000-0000-0000-00000000c0ea', 'test', '{"x":1}', 'manual_review', array['reason']);
  assert (select count(*) from risk_assessments where subject_id = '00000000-0000-0000-0000-00000000c0ea' and outcome = 'manual_review') = 1, 'recorded';

  assert not public.risk_approved('00000000-0000-0000-0000-00000000c0ea', (select v from rk where k = 'code')), 'not approved yet';
  perform public.request_risk_review('00000000-0000-0000-0000-00000000c0ea', (select v from rk where k = 'code'), array['6 orders in the last 24 hours'], '{}');
  perform public.request_risk_review('00000000-0000-0000-0000-00000000c0ea', (select v from rk where k = 'code'), array['again'], '{}');
  select id into v_case from exception_items where evidence ->> 'kind' = 'risk_review' and status = 'open';
  assert (select count(*) from exception_items where evidence ->> 'kind' = 'risk_review' and status = 'open') = 1, 'one case';

  begin
    perform public.approve_risk_review(v_case, '00000000-0000-0000-0000-00000000c0d2');
    assert false, 'non-staff approved';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
end $$;
reset role;

insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-00000000c0d3', 'support') on conflict do nothing;
set role service_role;
do $$ begin
  perform public.approve_risk_review((select id from exception_items where evidence ->> 'kind' = 'risk_review' and status = 'open'), '00000000-0000-0000-0000-00000000c0d3');
  assert public.risk_approved('00000000-0000-0000-0000-00000000c0ea', (select v from rk where k = 'code')), 'approved';
  assert (select count(*) from exception_items where evidence ->> 'kind' = 'risk_review' and status = 'open') = 0, 'case resolved';
end $$;
reset role;

select 'risk review invariants passed';
