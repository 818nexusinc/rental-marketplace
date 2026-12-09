-- Language switch: people change only their own preferred language, to a supported value.
\set ON_ERROR_STOP on

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0d2', false);
do $$
declare v_other text := (select preferred_locale from profiles where id = '00000000-0000-0000-0000-00000000c0d3');
begin
  perform public.set_preferred_locale('fr-CA');
  assert (select preferred_locale from profiles where id = '00000000-0000-0000-0000-00000000c0d2') = 'fr-CA', 'switched to French';
  assert (select preferred_locale from profiles where id = '00000000-0000-0000-0000-00000000c0d3') is not distinct from v_other, 'others untouched';
  begin
    perform public.set_preferred_locale('de-DE');
    assert false, 'only English or French';
  exception when others then assert sqlerrm = 'invalid_locale', sqlerrm;
  end;
  perform public.set_preferred_locale('en-CA');
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform public.set_preferred_locale('fr-CA');
    assert false, 'anon cannot call';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

\echo 'preferred language invariants passed'
