-- Admin tools: approval settings, store limits, commission, suspension, support views, reports.
\set ON_ERROR_STOP on
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000ad701', 'boss@admin.test', now()), ('00000000-0000-0000-0000-0000000ad702', 'user@admin.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000ad701', 'Boss Admin'), ('00000000-0000-0000-0000-0000000ad702', 'Some User')
on conflict (id) do nothing;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000ad701', 'admin');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ad702', false);
do $$ begin
  begin perform public.save_platform_setting('review_all_listings', 'true'); assert false, 'non-staff'; exception when insufficient_privilege then null; end;
  begin perform * from public.report_sales(30); assert false, 'report non-staff'; exception when insufficient_privilege then null; end;
  -- sign-up limit: 3 stores a day
  perform public.quick_start_store('E1C 1A1', 'Moncton');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000ad701', false);
do $$ begin
  begin perform public.save_platform_setting('store_plans_billing', '"on"'); assert false, 'billing'; exception when others then assert sqlerrm = 'billing_needs_founder', sqlerrm; end;
  perform public.save_platform_setting('max_new_stores_per_day', '1');
  perform * from public.report_sales(30);
  perform * from public.report_products(30);
  perform * from public.report_stores(30);
  perform * from public.report_users(30);
  perform * from public.report_inventory();
  perform public.set_category_commission((select slug from categories order by sort_order limit 1), 1500::smallint);
  perform public.open_support_view((select organization_id from organization_members where profile_id = '00000000-0000-0000-0000-0000000ad702' limit 1), 'Helping with payouts');
  perform public.suspend_user('00000000-0000-0000-0000-0000000ad702', true, 'Fraud check');
end $$;
reset role;
do $$ begin
  assert (select count(*) from staff_support_views) >= 1, 'support view logged';
  -- second store today is refused
  begin
    insert into organizations (kind, display_name, handle, business_models, created_by, status)
    values ('individual', 'Another', 'another-x1', '{rental}', '00000000-0000-0000-0000-0000000ad702', 'active');
    assert false, 'limit';
  exception when others then assert sqlerrm = 'too_many_stores', sqlerrm; end;
  -- suspended users can't order
  begin
    insert into orders (order_number, customer_profile_id, status, subtotal_cents, total_charged_cents) values ('RM-AD702AD702', '00000000-0000-0000-0000-0000000ad702', 'pending_payment', 100, 100);
    assert false, 'suspended order';
  exception when others then assert sqlerrm = 'account_suspended', sqlerrm; end;
end $$;
update platform_settings set value = '3' where key = 'max_new_stores_per_day';
update profiles set suspended_at = null where id = '00000000-0000-0000-0000-0000000ad702';
update categories set commission_bps = 1000;
select 'admin tools invariants passed';
