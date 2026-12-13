-- Payout fields are platform-controlled; payouts_enabled must match the Stripe capability.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b7', 'payouts@example.test');

grant usage on schema public, auth, storage to authenticated;
-- table grants come from the Supabase-like defaults in local-auth-stub.sql
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b7', false);

create temp table po (org uuid);
grant all on po to authenticated;
insert into po select public.create_vendor_organization('individual', 'Payout Rentals', null, 'payout-rentals', '{rental}',
  '5 King St', null, 'Saint John', 'NB', 'E2L 1G1');

do $$
declare v_org uuid := (select org from po);
begin
  assert (select payout_status from public.organizations where id = v_org) = 'not_started', 'starts not_started';
  begin
    update public.organizations set payout_status = 'active' where id = v_org;
    assert false, 'vendor must not set payout status';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.organizations set stripe_account_id = 'acct_fake', stripe_account_sandbox = true where id = v_org;
    assert false, 'vendor must not link a Stripe account';
  exception when insufficient_privilege then null;
  end;
  -- Webhook log is service-role only (RLS with no policies)
  begin
    assert (select count(*) from public.provider_webhook_events) = 0, 'vendor sees no webhook events';
  exception when insufficient_privilege then null; -- no access at all is fine too
  end;
  begin
    insert into public.provider_webhook_events (provider, event_id, event_type, is_sandbox) values ('stripe', 'evt_1', 'x', true);
    assert false, 'vendor must not write webhook events';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

do $$
declare v_org uuid := (select org from po);
begin
  update public.organizations set stripe_account_id = 'acct_test_1', stripe_account_sandbox = true, payout_status = 'pending' where id = v_org;
  begin
    update public.organizations set payouts_enabled = true where id = v_org;
    assert false, 'payouts_enabled needs an active transfer capability';
  exception when check_violation then null;
  end;
  update public.organizations set payout_status = 'active', payouts_enabled = true where id = v_org;
  begin
    update public.organizations set payout_status = 'restricted' where id = v_org;
    assert false, 'restricted account cannot keep payouts on';
  exception when check_violation then null;
  end;
end $$;

\echo 'payout invariants passed'
