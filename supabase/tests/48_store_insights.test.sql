-- Store insights: members with money roles only; numbers add up from paid orders.
\set ON_ERROR_STOP on
create temp table si (k text primary key, v text);
grant all on si to authenticated;
insert into si select 'org', vo.organization_id::text from vendor_orders vo join orders o on o.id = vo.order_id
  join payments p on p.order_id = o.id and p.status = 'succeeded' where not o.is_demo group by vo.organization_id order by count(*) desc limit 1;
insert into si select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from si where k = 'org') and m.role = 'owner';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ begin
  perform public.store_insights((select v::uuid from si where k = 'org'));
  assert false, 'stranger';
exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
end $$;
select set_config('request.jwt.claim.sub', (select v from si where k = 'owner'), false);
do $$ declare j jsonb; n int; begin
  j := public.store_insights((select v::uuid from si where k = 'org'), 12);
  assert jsonb_array_length(j -> 'months') between 12 and 13, format('months %s', jsonb_array_length(j -> 'months'));
  assert (j -> 'totals' ->> 'orders')::int >= 1, format('orders %s', j -> 'totals');
  assert (j -> 'totals' ->> 'gross_cents')::bigint = (select sum((m ->> 'rental_cents')::bigint + (m ->> 'sale_cents')::bigint) from jsonb_array_elements(j -> 'months') m), 'months add up';
  assert (j -> 'totals' ->> 'commission_cents')::bigint <= (j -> 'totals' ->> 'gross_cents')::bigint, 'commission <= gross';
  begin
    perform public.store_insights((select v::uuid from si where k = 'org'), 99);
    assert false, 'range';
  exception when others then assert sqlerrm = 'months_out_of_range', sqlerrm;
  end;
end $$;
reset role;
select 'store insights invariants passed';
