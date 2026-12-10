-- Privacy requests: exports logged and limited; one open closure request with a staff case;
-- withdrawing dismisses the case; requests are private.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0ea', false);
do $$ begin
  for i in 1..5 loop perform public.log_data_export(); end loop;
  begin
    perform public.log_data_export();
    assert false, 'export limit';
  exception when others then assert sqlerrm = 'too_many_exports', sqlerrm;
  end;
  perform public.request_account_closure('  Moving away  ');
  begin
    perform public.request_account_closure('again');
    assert false, 'one open request';
  exception when others then assert sqlerrm = 'already_requested', sqlerrm;
  end;
  assert (select reason from privacy_requests where kind = 'closure' and status = 'open') = 'Moving away', 'own request readable';
  -- No direct writes.
  begin
    update privacy_requests set status = 'done' where kind = 'closure';
  exception when insufficient_privilege then null;
  end;
  assert (select status from privacy_requests where kind = 'closure') = 'open', 'no direct edits';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$ begin
  assert (select count(*) from privacy_requests) = 0, 'private';
end $$;
reset role;

do $$ begin
  assert (select count(*) from exception_items where related_type = 'profile' and related_id = '00000000-0000-0000-0000-00000000c0ea'
          and evidence ->> 'kind' = 'account_closure' and status = 'open' and due_at is not null) = 1, 'staff case';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0ea', false);
do $$ begin
  perform public.withdraw_account_closure();
  assert (select status from privacy_requests where kind = 'closure') = 'declined', 'withdrawn';
  perform public.request_account_closure(null);
end $$;
reset role;
do $$ begin
  assert (select count(*) from exception_items where related_type = 'profile' and related_id = '00000000-0000-0000-0000-00000000c0ea'
          and evidence ->> 'kind' = 'account_closure' and status = 'dismissed') = 1, 'old case dismissed';
  assert (select count(*) from exception_items where related_type = 'profile' and related_id = '00000000-0000-0000-0000-00000000c0ea'
          and evidence ->> 'kind' = 'account_closure' and status = 'open') = 1, 'new case open';
end $$;

select 'privacy request invariants passed';
