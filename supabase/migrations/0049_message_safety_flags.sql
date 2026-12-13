-- 0049_message_safety_flags.sql
-- Messages that ask to pay outside the platform (e-transfer, cash only, payment apps, wire,
-- crypto) open one low-severity staff case per conversation, with the message as evidence.
-- Nothing is blocked or rewritten: people see a safety note next to such messages in the app,
-- and staff decide. The same patterns live in src/modules/messages/safety.ts.

create or replace function app.asks_off_platform_payment(p_body text) returns boolean
language sql immutable as $$
  select p_body ~* '(e-?transfer|interac|virement|venmo|zelle|cash ?app|paypal|western union|moneygram|wire transfer|bitcoin|crypto|gift ?cards?|cartes?-cadeaux|cash only|comptant seulement|pay (me )?(in )?cash|payer (en )?comptant)';
$$;

create or replace function app.flag_off_platform_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if app.asks_off_platform_payment(new.body) then
    perform public.open_exception_once('messages', 'off_platform_payment', 'low',
      'Message mentions paying outside the platform', 'order_conversation', new.vendor_order_id::text,
      'Read the conversation. Remind both sides that deposits, refunds and our help only cover payments made on the platform.',
      jsonb_build_object('message_id', new.id, 'side', new.author_side));
  end if;
  return new;
end $$;
create trigger order_messages_flag_payment after insert on public.order_messages
  for each row execute function app.flag_off_platform_payment();
