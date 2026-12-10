-- Purchase returns: the store's window is copied onto new orders; the buyer asks within it;
-- the store accepts or declines (decline needs a note, opens a case); a refund closes it.
\set ON_ERROR_STOP on

create temp table sr (k text primary key, v text);
grant all on sr to authenticated, service_role;
insert into sr
  select 'order', o.order_number from orders o join payments p on p.order_id = o.id
  where p.stripe_payment_intent_id = 'pi_sale_1';
insert into sr select 'org', vo.organization_id::text from vendor_orders vo join orders o on o.id = vo.order_id where o.order_number = (select v from sr where k = 'order');
insert into sr select 'buyer', o.customer_profile_id::text from orders o where o.order_number = (select v from sr where k = 'order');
insert into sr select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from sr where k = 'org') and m.role = 'owner';
insert into sr select 'vo', vo.id::text from vendor_orders vo join orders o on o.id = vo.order_id where o.order_number = (select v from sr where k = 'order');

do $$ begin assert (select count(*) from sr) = 5, format('fixtures %s', (select count(*) from sr)); end $$;

-- Orders placed before any policy have no returns.
do $$ begin assert (select return_days from vendor_orders where id = (select v::uuid from sr where k = 'vo')) = 0, 'snapshot default 0'; end $$;

set role authenticated;
-- The owner sets 14 days; a stranger can't.
select set_config('request.jwt.claim.sub', (select v from sr where k = 'buyer'), false);
do $$ begin
  perform public.set_sale_return_policy((select v::uuid from sr where k = 'org'), 14, 'Unused, in the box');
  assert false, 'buyer sets policy';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
do $$ declare s record; begin
  select * into s from public.sale_return_status((select v from sr where k = 'order'));
  assert not s.eligible and s.reason = 'no_returns', format('%s', s);
end $$;
select set_config('request.jwt.claim.sub', (select v from sr where k = 'owner'), false);
do $$ begin
  begin
    perform public.set_sale_return_policy((select v::uuid from sr where k = 'org'), 10, null);
    assert false, 'odd window';
  exception when others then assert sqlerrm = 'invalid_days', sqlerrm;
  end;
  perform public.set_sale_return_policy((select v::uuid from sr where k = 'org'), 14, 'Unused, in the box');
end $$;
reset role;

-- New vendor orders copy the policy in force; the old order keeps 0 until we simulate a newer one.
do $$ declare v_new uuid; begin
  insert into vendor_orders (order_id, organization_id)
  select o.id, (select v::uuid from sr where k = 'org') from orders o
  where not exists (select 1 from vendor_orders x where x.order_id = o.id and x.organization_id = (select v::uuid from sr where k = 'org')) limit 1
  returning id into v_new;
  assert (select return_days from vendor_orders where id = v_new) = 14, 'snapshot taken';
  delete from vendor_orders where id = v_new;
  update vendor_orders set return_days = 14 where id = (select v::uuid from sr where k = 'vo');
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', (select v from sr where k = 'buyer'), false);
do $$ declare s record; v_id uuid; begin
  select * into s from public.sale_return_status((select v from sr where k = 'order'));
  assert s.eligible and s.return_days = 14 and s.store_policy_note = 'Unused, in the box', format('%s', s);
  begin
    perform public.request_sale_return((select v from sr where k = 'order'), ' ');
    assert false, 'reason';
  exception when others then assert sqlerrm = 'reason_required', sqlerrm;
  end;
  v_id := public.request_sale_return((select v from sr where k = 'order'), 'It does not fit my shelf');
  insert into sr values ('req', v_id::text);
  begin
    perform public.request_sale_return((select v from sr where k = 'order'), 'again');
    assert false, 'twice';
  exception when others then assert sqlerrm = 'already_requested', sqlerrm;
  end;
  -- The buyer can't answer their own request.
  begin
    perform public.answer_sale_return(v_id, true, null);
    assert false, 'buyer answers';
  exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
  end;
end $$;

select set_config('request.jwt.claim.sub', (select v from sr where k = 'owner'), false);
do $$ declare v_id uuid := (select v::uuid from sr where k = 'req'); begin
  assert (select count(*) from public.store_return_requests((select v::uuid from sr where k = 'org')) where id = v_id and status = 'requested') = 1, 'store queue';
  begin
    perform public.answer_sale_return(v_id, false, '');
    assert false, 'decline without note';
  exception when others then assert sqlerrm = 'note_required', sqlerrm;
  end;
  perform public.answer_sale_return(v_id, true, 'Bring it back Saturday');
  begin
    perform public.answer_sale_return(v_id, true, null);
    assert false, 'answer twice';
  exception when others then assert sqlerrm = 'already_answered', sqlerrm;
  end;
end $$;
reset role;

-- The refund closes the accepted return.
insert into refunds (payment_id, amount_cents, reason, status)
select p.id, 100, 'return', 'succeeded' from payments p where p.stripe_payment_intent_id = 'pi_sale_1';
do $$ begin
  assert (select status from sale_return_requests where id = (select v::uuid from sr where k = 'req')) = 'refunded', 'refund closes return';
end $$;

-- Window closed: move the pick-up back 30 days (history is append-only, so bypass triggers in the test).
set session_replication_role = replica;
update order_status_history set created_at = now() - interval '30 days'
where subject_type = 'sale_fulfilment' and to_status = 'completed'
  and subject_id = (select sf.id from sale_fulfilments sf join order_items oi on oi.id = sf.order_item_id where oi.vendor_order_id = (select v::uuid from sr where k = 'vo'));
set session_replication_role = origin;
set role authenticated;
select set_config('request.jwt.claim.sub', (select v from sr where k = 'buyer'), false);
do $$ declare s record; begin
  select * into s from public.sale_return_status((select v from sr where k = 'order'));
  assert not s.eligible and s.reason = 'window_closed', format('%s', s);
end $$;
-- Strangers see nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  assert (select count(*) from public.sale_return_status((select v from sr where k = 'order'))) = 0, 'stranger';
  assert (select count(*) from sale_return_requests) = 0, 'rls';
end $$;
reset role;
select 'sale return invariants passed';
