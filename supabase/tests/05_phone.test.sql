-- Phone confirmation from Supabase Auth becomes a phone verification record.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000f1', 'phone@example.test', now());

update auth.users set phone = '15065550123' where id = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  assert not exists (select 1 from public.trust_badges where profile_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'phone'), 'no badge before the code is confirmed';
end $$;

update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  assert exists (select 1 from public.trust_badges where profile_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'phone'), 'phone badge';
  assert (select evidence_summary ->> 'last4' from public.verification_records
          where profile_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'phone') = '0123', 'only last 4 kept';
end $$;

-- Changing to a new confirmed number revokes the old record and adds a new one
update auth.users set phone = '15065559876', phone_confirmed_at = now() + interval '1 minute' where id = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  assert (select count(*) from public.verification_records where profile_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'phone' and outcome = 'verified') = 1, 'one live phone record';
  assert (select count(*) from public.verification_records where profile_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'phone' and outcome = 'revoked') = 1, 'old one revoked';
  assert exists (select 1 from public.trust_badges where profile_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'phone'), 'still has badge';
end $$;

\echo 'phone invariants passed'
