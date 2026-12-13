\set ON_ERROR_STOP on
create temp table eq (k text primary key, v text);
grant all on eq to authenticated, service_role, anon;
insert into eq select 'product', p.id::text from products p join product_offers po on po.product_id = p.id and po.offer_type = 'rent' and po.is_active
  join organizations o on o.id = p.organization_id and o.status = 'active' join inventory_pools ip on ip.product_id = p.id where p.status = 'published' order by p.created_at limit 1;
insert into eq select 'code', share_code from products where id = (select v::uuid from eq where k = 'product');
insert into eq select 'org', organization_id::text from products where id = (select v::uuid from eq where k = 'product');
insert into eq select 'owner', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from eq where k = 'org') and m.role = 'owner';

set role authenticated;
select set_config('request.jwt.claim.sub', (select v from eq where k = 'owner'), false);
select public.set_ex_rental((select v::uuid from eq where k = 'product'), true);
reset role;
set role anon;
do $$ declare h record; begin
  select * into h from public.listing_history((select v from eq where k = 'code'));
  assert h.ex_rental and h.times_rented >= 0, format('%s', h);
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
do $$ declare v_id uuid; begin
  begin
    perform public.request_rental_quote((select v from eq where k = 'code'), 9999, current_date + 10, current_date + 12, null, 'x');
    assert false, 'too many units';
  exception when others then assert sqlerrm = 'invalid_quantity', sqlerrm;
  end;
  begin
    perform public.request_rental_quote((select v from eq where k = 'code'), 1, current_date - 2, current_date + 1, null, 'x');
    assert false, 'past';
  exception when others then assert sqlerrm = 'invalid_dates', sqlerrm;
  end;
  v_id := public.request_rental_quote((select v from eq where k = 'code'), 1, current_date + 10, current_date + 12, 'Acme Events', 'For a wedding');
  insert into eq values ('quote', v_id::text);
  begin
    perform public.request_rental_quote((select v from eq where k = 'code'), 1, current_date + 10, current_date + 12, null, 'again');
    assert false, 'one open per item';
  exception when unique_violation then null;
  end;
  begin
    perform public.answer_rental_quote(v_id, 5000, 0, null, false);
    assert false, 'customer answers';
  exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
  end;
end $$;
select set_config('request.jwt.claim.sub', (select v from eq where k = 'owner'), false);
do $$ begin
  begin
    perform public.request_rental_quote((select v from eq where k = 'code'), 1, current_date + 10, current_date + 12, null, 'own');
    assert false, 'own listing';
  exception when others then assert sqlerrm = 'own_listing', sqlerrm;
  end;
  begin
    perform public.answer_rental_quote((select v::uuid from eq where k = 'quote'), 50, 0, null, false);
    assert false, 'tiny amount';
  exception when others then assert sqlerrm = 'invalid_amount', sqlerrm;
  end;
  perform public.answer_rental_quote((select v::uuid from eq where k = 'quote'), 25000, 10000, 'Includes setup', false);
end $$;
reset role;
set role service_role;
do $$ declare q record; begin
  select * into q from public.quote_for_checkout((select v::uuid from eq where k = 'quote'), '00000000-0000-0000-0000-0000000f0003');
  assert q.subtotal_cents = 25000 and q.deposit_cents = 10000 and q.quantity = 1, format('%s', q);
  assert (select count(*) from public.quote_for_checkout((select v::uuid from eq where k = 'quote'), '00000000-0000-0000-0000-0000000f0002')) = 0, 'other customer';
end $$;
reset role;
-- Expired quotes can't be paid.
update rental_quotes set expires_at = now() - interval '1 minute' where id = (select v::uuid from eq where k = 'quote');
set role service_role;
do $$ begin
  assert (select count(*) from public.quote_for_checkout((select v::uuid from eq where k = 'quote'), '00000000-0000-0000-0000-0000000f0003')) = 0, 'expired';
  assert (select status from rental_quotes where id = (select v::uuid from eq where k = 'quote')) = 'expired', 'marked expired';
end $$;
reset role;
select 'ex-rental and quote invariants passed';
