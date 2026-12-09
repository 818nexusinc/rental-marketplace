-- Vendor insurance certificates: owners submit, staff review, badge follows approved unexpired certificates.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'insured-owner@example.test'),
  ('00000000-0000-0000-0000-0000000001a2', 'insurance-staff@example.test'),
  ('00000000-0000-0000-0000-0000000001a3', 'stranger@example.test')
on conflict do nothing;
insert into public.organizations (id, kind, display_name, created_by)
values ('10000000-0000-0000-0000-0000000001a1', 'individual', 'Insured Rentals', '00000000-0000-0000-0000-0000000001a1');
insert into public.staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000001a2', 'insurance_ops');

set role service_role;
do $$
declare
  v_org uuid := '10000000-0000-0000-0000-0000000001a1';
  v_owner uuid := '00000000-0000-0000-0000-0000000001a1';
  v_staff uuid := '00000000-0000-0000-0000-0000000001a2';
  h text := repeat('b', 64);
  c1 uuid; c2 uuid; c3 uuid;
begin
  c1 := public.submit_insurance_certificate(v_org, v_owner, 'commercial_liability', 'Insured Rentals Inc.', 'Acme Mutual', 'POL-1',
    200000000, current_date - 30, current_date + 365, v_org || '/' || gen_random_uuid() || '.pdf', h);
  assert (select review_status from vendor_insurance_certificates where id = c1) = 'pending', 'starts pending';

  begin
    perform public.submit_insurance_certificate(v_org, '00000000-0000-0000-0000-0000000001a3', 'equipment', 'X', 'Y', 'Z',
      null, current_date - 1, current_date + 10, v_org || '/' || gen_random_uuid() || '.pdf', h);
    assert false, 'a stranger cannot submit';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.submit_insurance_certificate(v_org, v_owner, 'equipment', 'X', 'Y', 'Z',
      null, current_date - 100, current_date - 1, v_org || '/' || gen_random_uuid() || '.pdf', h);
    assert false, 'expired certificate';
  exception when others then assert sqlerrm = 'already_expired', sqlerrm;
  end;
  begin
    perform public.submit_insurance_certificate(v_org, v_owner, 'equipment', 'X', 'Y', 'Z',
      null, current_date - 1, current_date + 10, 'elsewhere/' || gen_random_uuid() || '.pdf', h);
    assert false, 'path outside the store folder';
  exception when others then assert sqlerrm = 'invalid_path', sqlerrm;
  end;

  -- Vendors can't approve themselves; reject needs a note.
  begin
    perform public.review_insurance_certificate(c1, v_owner, 'verify');
    assert false, 'non-staff review';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm;
  end;
  begin
    perform public.review_insurance_certificate(c1, v_staff, 'reject', '  ');
    assert false, 'reject without note';
  exception when others then assert sqlerrm = 'note_required', sqlerrm;
  end;

  assert public.review_insurance_certificate(c1, v_staff, 'verify') = 'verified', 'verified';
  assert exists (select 1 from trust_badges where organization_id = v_org and kind = 'insurance'), 'badge shown';
  assert 'insurance' = any (app.org_public_badges(v_org)), 'public badge';
  begin
    perform public.review_insurance_certificate(c1, v_staff, 'verify');
    assert false, 'verify twice';
  exception when others then assert sqlerrm = 'not_pending', sqlerrm;
  end;

  -- A second, shorter certificate doesn't shorten the badge.
  c2 := public.submit_insurance_certificate(v_org, v_owner, 'equipment', 'Insured Rentals Inc.', 'Acme Mutual', 'POL-2',
    null, current_date - 1, current_date + 20, v_org || '/' || gen_random_uuid() || '.jpg', h);
  perform public.review_insurance_certificate(c2, v_staff, 'verify');
  assert (select expires_at from trust_badges where organization_id = v_org and kind = 'insurance')
    > now() + interval '300 days', 'badge runs to the latest expiry';

  -- Revoking one keeps the badge while another is valid; revoking the last removes it.
  perform public.review_insurance_certificate(c1, v_staff, 'revoke', 'Policy cancelled');
  assert exists (select 1 from trust_badges where organization_id = v_org and kind = 'insurance'), 'badge kept by c2';
  perform public.review_insurance_certificate(c2, v_staff, 'revoke', 'Policy cancelled');
  assert not exists (select 1 from trust_badges where organization_id = v_org and kind = 'insurance'), 'badge removed';

  c3 := public.submit_insurance_certificate(v_org, v_owner, 'other', 'Insured Rentals Inc.', 'Acme Mutual', 'POL-3',
    null, current_date - 1, current_date + 20, v_org || '/' || gen_random_uuid() || '.png', h);
  assert public.review_insurance_certificate(c3, v_staff, 'reject', 'Name does not match the store') = 'rejected', 'rejected';
  assert not exists (select 1 from trust_badges where organization_id = v_org and kind = 'insurance'), 'rejection gives no badge';

  -- Submitted facts can't be changed or deleted.
  begin
    update vendor_insurance_certificates set expires_on = expires_on + 365 where id = c3;
    assert false, 'facts are fixed';
  exception when others then assert sqlerrm = 'insurance_certificate_fixed', sqlerrm;
  end;
  begin
    delete from vendor_insurance_certificates where id = c3;
    assert false, 'kept';
  exception when others then assert sqlerrm = 'insurance_certificates_kept', sqlerrm;
  end;

  assert public.expire_insurance_certificates() = 0, 'nothing expired yet';
end $$;
reset role;

-- Not callable by signed-in users directly.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.review_insurance_certificate(uuid, uuid, text, text)', 'execute'), 'review is server-only';
  assert not has_function_privilege('authenticated', 'public.submit_insurance_certificate(uuid, uuid, text, text, text, text, bigint, date, date, text, text)', 'execute'), 'submit is server-only';
  assert (select public from storage.buckets where id = 'insurance-certificates') = false, 'private bucket';
end $$;
\echo insurance certificate invariants passed
