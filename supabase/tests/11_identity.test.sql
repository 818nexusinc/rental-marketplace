-- ID check outcomes become records; sandbox results count for test checkout only.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c1d1', 'idcheck@example.test');

set role service_role;
do $$
declare v uuid := '00000000-0000-0000-0000-00000000c1d1';
begin
  assert public.record_identity_check(v, 'vs_1', 'processing', '{}', true) = 'processing', 'processing';
  assert public.record_identity_check(v, 'vs_1', 'verified', '{"age_over_18": true, "document_country": "CA", "address_province": "NB", "address_country": "CA"}', true) = 'verified', 'verified';
  assert public.record_identity_check(v, 'vs_1', 'verified', '{"age_over_18": true}', true) = 'already_recorded', 'idempotent';
  assert public.customer_verified_kinds(v, true) @> '{identity_document,address}', 'test mode counts sandbox';
  assert not (public.customer_verified_kinds(v, false) && '{identity_document,address}'), 'live mode ignores sandbox';
  assert not exists (select 1 from trust_badges where profile_id = v and kind = 'identity_document'), 'no public sandbox badge';

  assert public.record_identity_check(v, 'vs_2', 'verified', '{"age_over_18": false}', true) = 'requires_review', 'minors go to review';
  begin
    perform public.record_identity_check('00000000-0000-0000-0000-00000000c0d2', 'vs_1', 'verified', '{}', true);
    assert false, 'session belongs to someone else';
  exception when others then assert sqlerrm = 'session_profile_mismatch', sqlerrm;
  end;
  assert (select commission_bps from categories limit 1) = 1000, '10% commission default';
end $$;
reset role;

set role authenticated;
do $$ begin
  perform public.record_identity_check(gen_random_uuid(), 'vs_x', 'verified', '{}', false);
  assert false, 'users cannot record their own ID checks';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'identity invariants passed'
