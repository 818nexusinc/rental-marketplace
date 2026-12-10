-- Messages asking to pay off-platform open one staff case per conversation; others don't.
\set ON_ERROR_STOP on
do $$ begin
  assert app.asks_off_platform_payment('Can you just e-transfer me instead?'), 'etransfer';
  assert app.asks_off_platform_payment('Interac works'), 'interac';
  assert app.asks_off_platform_payment('Je préfère un virement'), 'virement';
  assert app.asks_off_platform_payment('cash only please'), 'cash only';
  assert not app.asks_off_platform_payment('See you Saturday at 10, bring the receipt'), 'ordinary';
end $$;

do $$
declare v_vo uuid; v_author uuid; v_side text; n int;
begin
  select m.vendor_order_id, m.author_profile_id, m.author_side into v_vo, v_author, v_side from order_messages m limit 1;
  assert v_vo is not null, 'fixture conversation';
  insert into order_messages (vendor_order_id, author_profile_id, author_side, body) values (v_vo, v_author, v_side, 'Pay me by e-transfer and skip the fees');
  insert into order_messages (vendor_order_id, author_profile_id, author_side, body) values (v_vo, v_author, v_side, 'Or venmo');
  select count(*) into n from exception_items where related_type = 'order_conversation' and related_id = v_vo::text and status in ('open', 'in_progress');
  assert n = 1, format('one case per conversation, got %s', n);
end $$;
select 'message safety flag invariants passed';
