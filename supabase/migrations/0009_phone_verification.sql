-- 0009 Phone verification: when Supabase Auth confirms a phone number (one-time code by SMS),
-- record it as a phone verification (Trust Passport level 2 with a verified address).
-- Only the last four digits are kept with the record; the number itself stays in auth.users.

create or replace function app.record_phone_verification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.phone_confirmed_at is not null and new.phone is not null
     and (tg_op = 'INSERT' or old.phone_confirmed_at is distinct from new.phone_confirmed_at
          or old.phone is distinct from new.phone) then
    -- A new number replaces the old one's badge.
    update public.verification_records set outcome = 'revoked'
     where profile_id = new.id and kind = 'phone' and outcome = 'verified';
    insert into public.verification_records (profile_id, kind, outcome, evidence_summary)
    values (new.id, 'phone', 'verified',
            jsonb_build_object('source', 'supabase_auth', 'last4', right(new.phone, 4)));
  end if;
  return new;
end $$;

create trigger on_auth_user_phone_confirmed after insert or update of phone_confirmed_at, phone on auth.users
  for each row execute function app.record_phone_verification();
