-- AI workforce: agents off by default and capped at "prepare"; proposals only within range,
-- applied only by the store's owner/manager, refused if the price moved; automations send once.
\set ON_ERROR_STOP on
create temp table aw (k text primary key, v text);
grant all on aw to authenticated, service_role;
insert into aw select 'offer', po.id::text from product_offers po join products p on p.id = po.product_id
  where po.offer_type = 'rent' and po.is_active and p.status = 'published' and po.daily_rate_cents > 0 order by p.created_at limit 1;
insert into aw select 'org', p.organization_id::text from product_offers po join products p on p.id = po.product_id where po.id = (select v::uuid from aw where k = 'offer');
insert into aw select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from aw where k = 'org') and m.role = 'owner';
insert into aw select 'rate', daily_rate_cents::text from product_offers where id = (select v::uuid from aw where k = 'offer');

do $$ begin
  assert (select count(*) from ai_agents) = 27, 'registry has the 23 agents plus 4 growth agents (0073)';
  assert not exists (select 1 from ai_agents where enabled), 'all off';
  assert not exists (select 1 from ai_agents where max_autonomy > 2), 'capped at prepare';
end $$;

set role service_role;
do $$ begin
  begin
    perform public.propose_price_change((select v::uuid from aw where k = 'offer'), 100, null, null, 'x');
    assert false, 'agent off';
  exception when others then assert sqlerrm = 'agent_off', sqlerrm;
  end;
  begin
    perform public.set_ai_agent('00000000-0000-0000-0000-0000000f0002', 'pricing', true, 2, 50);
    assert false, 'non admin';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.set_ai_agent('00000000-0000-0000-0000-0000000f0001', 'claims', true, 1, 50);
    assert false, 'unbuilt agent';
  exception when others then assert sqlerrm = 'not_built', sqlerrm;
  end;
  begin
    perform public.set_ai_agent('00000000-0000-0000-0000-0000000f0001', 'pricing', true, 3, 50);
    assert false, 'autonomy 3';
  exception when others then assert sqlerrm = 'autonomy_too_high', sqlerrm;
  end;
  perform public.set_ai_agent('00000000-0000-0000-0000-0000000f0001', 'pricing', true, 2, 50);
  assert public.ai_agent_allowed('pricing', 2), 'allowed';
  begin
    perform public.propose_price_change((select v::uuid from aw where k = 'offer'), (select v::int * 3 from aw where k = 'rate'), null, null, 'triple');
    assert false, 'out of range';
  exception when others then assert sqlerrm = 'out_of_range', sqlerrm;
  end;
  insert into aw select 'p1', public.propose_price_change((select v::uuid from aw where k = 'offer'), (select v::int + 100 from aw where k = 'rate'), null, null, 'Booked most weekends')::text;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  perform public.decide_ai_proposal((select v::uuid from aw where k = 'p1'), true);
  assert false, 'stranger applies';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
select set_config('request.jwt.claim.sub', (select v from aw where k = 'owner'), false);
do $$ begin
  assert public.decide_ai_proposal((select v::uuid from aw where k = 'p1'), true) = 'applied', 'applied';
  assert (select daily_rate_cents from product_offers where id = (select v::uuid from aw where k = 'offer')) = (select v::int + 100 from aw where k = 'rate'), 'price changed';
  begin
    perform public.decide_ai_proposal((select v::uuid from aw where k = 'p1'), true);
    assert false, 'twice';
  exception when others then assert sqlerrm = 'already_decided', sqlerrm;
  end;
end $$;
reset role;

-- A stale proposal (price moved meanwhile) is refused.
set role service_role;
insert into aw select 'p2', public.propose_price_change((select v::uuid from aw where k = 'offer'), (select v::int + 200 from aw where k = 'rate'), null, null, 'again')::text;
reset role;
update product_offers set daily_rate_cents = daily_rate_cents + 1 where id = (select v::uuid from aw where k = 'offer');
set role authenticated;
select set_config('request.jwt.claim.sub', (select v from aw where k = 'owner'), false);
do $$ begin assert public.decide_ai_proposal((select v::uuid from aw where k = 'p2'), true) = 'price_changed', 'stale'; end $$;

-- Automations: owner saves a rule; it posts once per order.
do $$ begin
  insert into aw select 'auto', public.save_store_automation((select v::uuid from aw where k = 'org'), null, 'order_confirmed', null, 'Thanks! Pick-up is at the side door.', true)::text;
end $$;
reset role;
do $$ declare v_order uuid; n int; begin
  select vo.order_id into v_order from vendor_orders vo join orders o on o.id = vo.order_id
  where vo.organization_id = (select v::uuid from aw where k = 'org') and o.status in ('confirmed', 'completed') and app.conversation_open(vo.id) limit 1;
  if v_order is null then raise notice 'no open conversation fixture; skipping send check'; return; end if;
  n := public.run_store_automations(v_order, 'order_confirmed');
  assert n = 1, format('sent %s', n);
  assert public.run_store_automations(v_order, 'order_confirmed') = 0, 'once per order';
  assert exists (select 1 from order_messages where automation_id = (select v::uuid from aw where k = 'auto')), 'marked automatic';
end $$;
select 'ai workforce invariants passed';

-- Send check on a store that has an open conversation.
do $$ declare v_vo record; v_auto uuid; n int; begin
  select vo.id, vo.order_id, vo.organization_id into v_vo from vendor_orders vo join orders o on o.id = vo.order_id
  where o.status in ('confirmed', 'completed') and app.conversation_open(vo.id) limit 1;
  assert v_vo.id is not null, 'fixture with an open conversation';
  insert into store_automations (organization_id, trigger_event, message, created_by)
  select v_vo.organization_id, 'order_confirmed', 'See you at pick-up!', m.profile_id from organization_members m
  where m.organization_id = v_vo.organization_id and m.role = 'owner' returning id into v_auto;
  n := public.run_store_automations(v_vo.order_id, 'order_confirmed');
  assert n >= 1, format('sent %s', n);
  assert public.run_store_automations(v_vo.order_id, 'order_confirmed') = 0, 'once per order';
  assert exists (select 1 from order_messages where automation_id = v_auto and vendor_order_id = v_vo.id), 'posted and marked automatic';
end $$;
select 'automation send invariants passed';
