-- Contact details and off-platform payment are refused in conversations and public text.
\set ON_ERROR_STOP on
do $$
declare
  strict_bad text[] := array[
    'email me at jo.smith@gmail.com', 'jo dot smith at gmail dot com', 'jo at gmail dot com', 'my gmail is jo.smith',
    'call me 506-555-0123', '(506) 555 0123', '+1 506 555 0123', '5065550123', 'my number is 555-0123',
    'five oh six five five five zero one two three', 'see www.example.com', 'https://bit.ly/abc', 'check mysite.ca',
    'whatsapp me', 'text me when you get here', 'my cell is below', 'appelez-moi demain', 'mon numéro est en bas', 'find me @jo_smith',
    'can you e-transfer instead', 'cash only please', 'Je préfère un virement Interac'];
  strict_ok text[] := array[
    'See you Saturday at 10:30 at the side door', 'Pick-up on 2027-01-15, return 2027-01-17', 'It costs $1,250.00 for the week',
    'The tent fits 4 people and weighs 6 kg', 'Order RM-ABCDEF0123 is ready', 'Thanks! Message me here if anything changes',
    'Bonjour, la tente est prête pour samedi', 'Size 120 x 60 x 75 cm'];
  public_ok text[] := array['Great for instagram photos', 'Dewalt DCD771C2 drill, 20V', 'Model 18V-55, barely used', 'Works with WhatsApp video calls'];
  s text;
begin
  foreach s in array strict_bad loop
    assert array_length(app.contact_violations(s, true), 1) > 0, format('should block: %s', s);
  end loop;
  foreach s in array strict_ok loop
    assert array_length(app.contact_violations(s, true), 1) is null, format('should allow: %s -> %s', s, app.contact_violations(s, true));
  end loop;
  foreach s in array public_ok loop
    assert array_length(app.contact_violations(s, false), 1) is null, format('public should allow: %s -> %s', s, app.contact_violations(s, false));
  end loop;
  assert app.contact_violations('call 506-555-0123 or jo@x.ca, e-transfer ok', true) @> '{phone,email,payment}', 'several kinds';
end $$;

-- Messages are refused in the database; nothing is stored.
do $$ declare v_vo uuid; v_author uuid; v_side text; n int; begin
  select m.vendor_order_id, m.author_profile_id, m.author_side into v_vo, v_author, v_side from order_messages m limit 1;
  select count(*) into n from order_messages;
  begin
    insert into order_messages (vendor_order_id, author_profile_id, author_side, body) values (v_vo, v_author, v_side, 'text me at 506 555 0123');
    assert false, 'message with a phone number stored';
  exception when others then assert sqlerrm = 'contact_details_blocked', sqlerrm;
  end;
  assert (select count(*) from order_messages) = n, 'nothing stored';
  insert into order_messages (vendor_order_id, author_profile_id, author_side, body) values (v_vo, v_author, v_side, 'See you at 10:30');
end $$;

-- Listings: public text is checked when it changes; untouched old text doesn't block other edits.
do $$ declare v_id uuid; begin
  select id into v_id from products limit 1;
  begin
    update products set description = 'Email me at seller@example.com' where id = v_id;
    assert false, 'listing with email';
  exception when others then assert sqlerrm = 'contact_details_blocked', sqlerrm;
  end;
  alter table products disable trigger products_contact;
  update products set description = 'legacy: call 506-555-0123' where id = v_id;
  alter table products enable trigger products_contact;
  update products set title = title || ' ' where id = v_id; -- description unchanged: allowed
end $$;

-- Attempts are counted (kinds only); a case opens after three in a week.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f0003', false);
select public.record_blocked_text('message', '{phone}');
select public.record_blocked_text('message', '{phone}'); -- within a minute: ignored
reset role;
update blocked_text_attempts set created_at = now() - interval '2 minutes' where profile_id = '00000000-0000-0000-0000-0000000f0003';
set role authenticated;
select public.record_blocked_text('message', '{email}');
reset role;
update blocked_text_attempts set created_at = created_at - interval '2 minutes' where profile_id = '00000000-0000-0000-0000-0000000f0003';
set role authenticated;
select public.record_blocked_text('quote', '{payment,bogus}');
reset role;
do $$ begin
  assert (select count(*) from blocked_text_attempts where profile_id = '00000000-0000-0000-0000-0000000f0003') = 3, 'three attempts';
  assert not exists (select 1 from blocked_text_attempts where 'bogus' = any (kinds)), 'unknown kinds dropped';
  assert exists (select 1 from exception_items where source = 'trust' and related_type = 'profile' and related_id = '00000000-0000-0000-0000-0000000f0003'), 'case opened';
end $$;
select 'contact blocking invariants passed';
