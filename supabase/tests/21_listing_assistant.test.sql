-- AI draft log: server writes, staff read, vendors can't read others' usage.
\set ON_ERROR_STOP on
set role service_role;
insert into ai_listing_drafts (profile_id, organization_id, model, photo_count, status, input_tokens, output_tokens)
values ('00000000-0000-0000-0000-0000000001a1', '10000000-0000-0000-0000-0000000001a1', 'claude-opus-5-5', 2, 'ok', 3000, 400);
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000001a1', false);
do $$ begin
  assert (select count(*) from ai_listing_drafts) = 0, 'not readable by vendors';
end $$;
reset role;
do $$ begin
  begin
    insert into ai_listing_drafts (profile_id, organization_id, model, status) values
      ('00000000-0000-0000-0000-0000000001a1', '10000000-0000-0000-0000-0000000001a1', 'x', 'maybe');
    assert false, 'status checked';
  exception when check_violation then null;
  end;
end $$;
\echo 'listing assistant invariants passed'
