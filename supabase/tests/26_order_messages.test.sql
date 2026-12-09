-- Order messages: only the customer and the store team can read or send; messages are
-- append-only; unread counts per person; reports open a staff case; rate limit; closes 30 days
-- after the order ends.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0ea', 'messager@example.test');
update profiles set display_name = 'Morgan Messager' where id = '00000000-0000-0000-0000-00000000c0ea';

create temp table om (k text primary key, v text);
grant all on om to authenticated, service_role, anon;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare v_org uuid := (select id from organizations where handle = 'moncton-tents'); r record;
begin
  select * into r from public.save_listing(v_org, null, 'camping-outdoor', 'Cooler box', '', 'good', null, null,
    array[v_org || '/cooler.webp'], null, '{"sale_price_cents": 0}', 1, true);
  insert into om values ('code', r.share_code), ('org', v_org);
end $$;
reset role;

set role service_role;
do $$
declare a record;
begin
  select * into a from public.claim_giveaway('00000000-0000-0000-0000-00000000c0ea', (select v from om where k = 'code'), '{"title":"Cooler box","kind":"giveaway"}');
  insert into om values ('order', a.order_id),
    ('number', (select order_number from orders where id = a.order_id)),
    ('vo', (select id from vendor_orders where order_id = a.order_id));
end $$;
reset role;

-- A stranger sees nothing and can't send.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from public.order_conversation((select v from om where k = 'number'))) = 0, 'stranger has no conversation';
  begin
    perform public.send_order_message((select v::uuid from om where k = 'vo'), 'hello');
    assert false, 'stranger sent';
  exception when others then assert sqlerrm = 'not_allowed', sqlerrm;
  end;
end $$;

-- The customer writes.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0ea', false);
do $$
declare c record; s record;
begin
  select * into c from public.order_conversation((select v from om where k = 'number'));
  assert c.side = 'customer' and c.is_open and c.store_name is not null, format('%s', c);
  begin
    perform public.send_order_message(c.vendor_order_id, '   ');
    assert false, 'empty';
  exception when others then assert sqlerrm = 'empty_message', sqlerrm;
  end;
  begin
    perform public.send_order_message(c.vendor_order_id, repeat('x', 2001));
    assert false, 'too long';
  exception when others then assert sqlerrm = 'too_long', sqlerrm;
  end;
  select * into s from public.send_order_message(c.vendor_order_id, '  Can I pick it up Saturday at 10?  ');
  assert s.side = 'customer', 'side';
  assert (select body from order_messages where id = s.message_id) = 'Can I pick it up Saturday at 10?', 'trimmed and readable by the author';
  assert (select unread from public.my_conversations()) = 0, 'own message is not unread';
  -- No direct writes or edits.
  begin
    insert into order_messages (vendor_order_id, author_profile_id, author_side, body)
    values (c.vendor_order_id, '00000000-0000-0000-0000-00000000c0ea', 'store', 'fake');
    assert false, 'direct insert';
  exception when insufficient_privilege then null;
  end;
  begin
    update order_messages set body = 'edited' where id = s.message_id;
  exception when insufficient_privilege then null;
  end;
  assert (select body from order_messages where id = s.message_id) = 'Can I pick it up Saturday at 10?', 'no edits';
end $$;

-- The store sees it as unread, reads it, answers.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$
declare c record;
begin
  select * into c from public.order_conversation((select v from om where k = 'number'));
  assert c.side = 'store' and c.customer_name = 'Morgan M.', format('%s', c);
  assert (select unread from public.my_conversations((select v::uuid from om where k = 'org')) where vendor_order_id = c.vendor_order_id) = 1, 'store unread';
  assert (select count(*) from public.my_conversations()) = 0, 'not a customer conversation for the owner';
  assert (select count(*) from order_messages where vendor_order_id = c.vendor_order_id) = 1, 'member reads';
  perform public.mark_conversation_read(c.vendor_order_id);
  assert (select unread from public.my_conversations((select v::uuid from om where k = 'org')) where vendor_order_id = c.vendor_order_id) = 0, 'read';
  perform public.send_order_message(c.vendor_order_id, 'Saturday 10 works. Ring the side door.');
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0ea', false);
do $$ begin
  assert (select unread from public.my_conversations()) = 1, 'customer unread';
  begin
    perform public.report_conversation((select v::uuid from om where k = 'vo'), ' ');
    assert false, 'reason needed';
  exception when others then assert sqlerrm = 'reason_required', sqlerrm;
  end;
  perform public.report_conversation((select v::uuid from om where k = 'vo'), 'Asked me to pay cash on the side');
  perform public.report_conversation((select v::uuid from om where k = 'vo'), 'again');
end $$;
-- The stranger still can't read any of it.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from order_messages where vendor_order_id = (select v::uuid from om where k = 'vo')) = 0, 'stranger reads';
end $$;
reset role;

do $$ begin
  assert (select count(*) from exception_items where related_type = 'vendor_order' and related_id = (select v from om where k = 'vo')
          and evidence ->> 'kind' = 'message_report' and status = 'open') = 1, 'one open case per conversation';
end $$;

-- Rate limit: 30 messages an hour per person.
insert into order_messages (vendor_order_id, author_profile_id, author_side, body)
select (select v::uuid from om where k = 'vo'), '00000000-0000-0000-0000-00000000c0ea', 'customer', 'm' || g from generate_series(1, 29) g;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0ea', false);
do $$ begin
  begin
    perform public.send_order_message((select v::uuid from om where k = 'vo'), 'one too many');
    assert false, 'rate limit';
  exception when others then assert sqlerrm = 'rate_limited', sqlerrm;
  end;
end $$;
reset role;

-- Closed 30 days after the order ends.
alter table orders disable trigger orders_touch;
update orders set status = 'cancelled', updated_at = now() - interval '31 days' where id = (select v::uuid from om where k = 'order');
alter table orders enable trigger orders_touch;
delete from order_messages where vendor_order_id = (select v::uuid from om where k = 'vo') and body like 'm%';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d1', false);
do $$ begin
  assert not (select is_open from public.order_conversation((select v from om where k = 'number'))), 'closed';
  begin
    perform public.send_order_message((select v::uuid from om where k = 'vo'), 'late');
    assert false, 'closed conversation';
  exception when others then assert sqlerrm = 'conversation_closed', sqlerrm;
  end;
end $$;
reset role;

select 'order message invariants passed';
