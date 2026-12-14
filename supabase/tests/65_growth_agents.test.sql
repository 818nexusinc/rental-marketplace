-- Growth agents: only admins decide drafts, final states stay final, "do not contact" is
-- permanent, store tips reach only that store's members and carry no contact details.
\set ON_ERROR_STOP on
create temp table ga (k text primary key, v text);
grant all on ga to authenticated, service_role, anon;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000006a001', 'boss@growth.test', now()), ('00000000-0000-0000-0000-00000006a002', 'nobody@growth.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-00000006a001', 'Growth Boss'), ('00000000-0000-0000-0000-00000006a002', 'Not Staff')
  on conflict (id) do nothing;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-00000006a001', 'admin');
insert into ga select 'org', o.id::text from organizations o where o.status = 'active' order by o.created_at limit 1;
insert into ga select 'member', m.profile_id::text from organization_members m where m.organization_id = (select v::uuid from ga where k = 'org') limit 1;

set role service_role;
do $$ declare d uuid; p uuid; t uuid; begin
  -- New agents exist, are built and start off.
  assert (select count(*) from ai_agents where key in ('social', 'matchmaker', 'community', 'seller_coach', 'orchestrator', 'content_seo', 'growth', 'marketplace') and implemented and not enabled and not auto_daily) = 8, 'growth team';
  assert (select (public.growth_metrics('00000000-0000-0000-0000-00000006a001', 7) ->> 'listings')::int) >= 0, 'metrics';
  begin perform public.growth_metrics('00000000-0000-0000-0000-00000006a002', 7); assert false, 'metrics staff only';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm; end;

  insert into growth_drafts (agent_key, kind, title, body, source) values ('social', 'social_post', 'Weekend rentals', 'Rent a tent this weekend.', 'template') returning id into d;
  begin perform public.decide_growth_draft('00000000-0000-0000-0000-00000006a002', d, 'approved'); assert false, 'not staff';
  exception when others then assert sqlerrm = 'not_authorized', sqlerrm; end;
  begin perform public.decide_growth_draft('00000000-0000-0000-0000-00000006a001', d, 'published'); assert false, 'approve first';
  exception when others then assert sqlerrm = 'approve_first', sqlerrm; end;
  perform public.decide_growth_draft('00000000-0000-0000-0000-00000006a001', d, 'approved', 'Weekend rentals near you', null);
  perform public.decide_growth_draft('00000000-0000-0000-0000-00000006a001', d, 'published', null, null, 'facebook');
  assert (select title from growth_drafts where id = d) = 'Weekend rentals near you', 'edited title kept';
  begin perform public.decide_growth_draft('00000000-0000-0000-0000-00000006a001', d, 'draft'); assert false, 'final';
  exception when others then assert sqlerrm = 'already_decided', sqlerrm; end;
  assert exists (select 1 from audit_events where entity_type = 'growth_draft' and entity_id = d::text), 'audited';

  p := public.save_outreach_prospect('00000000-0000-0000-0000-00000006a001', null, 'Moncton Party Rentals', 'rental_business', 'Moncton', null, 'Hello@Party.test', 'conspicuously_published', null);
  begin perform public.save_outreach_prospect('00000000-0000-0000-0000-00000006a001', null, 'Same email', 'other', null, null, 'hello@party.test', 'none', null); assert false, 'dup';
  exception when others then assert sqlerrm = 'duplicate', sqlerrm; end;
  perform public.set_prospect_status('00000000-0000-0000-0000-00000006a001', p, 'contacted');
  assert (select last_contacted_at is not null from outreach_prospects where id = p), 'contacted time';
  perform public.set_prospect_status('00000000-0000-0000-0000-00000006a001', p, 'do_not_contact');
  begin perform public.set_prospect_status('00000000-0000-0000-0000-00000006a001', p, 'contacted'); assert false, 'dnc permanent';
  exception when others then assert sqlerrm = 'do_not_contact', sqlerrm; end;

  begin perform public.add_store_tip('00000000-0000-0000-0000-00000006a001', (select v::uuid from ga where k = 'org'), 'seller_coach', 'Call us', 'Phone 506-555-1234 for help', null); assert false, 'contact blocked';
  exception when others then assert sqlerrm = 'contact_details_blocked', sqlerrm; end;
  t := public.add_store_tip('00000000-0000-0000-0000-00000006a001', (select v::uuid from ga where k = 'org'), 'seller_coach', 'Add a second photo', 'Listings with three photos get more visits.', '/sell/listings');
  insert into ga values ('tip', t::text);
  begin perform public.add_store_tip('00000000-0000-0000-0000-00000006a001', (select v::uuid from ga where k = 'org'), 'seller_coach', 'Bad link', 'Body text here', 'https://evil.test'); assert false, 'internal links only';
  exception when check_violation then null; end;
end $$;
reset role;

-- A member sees and closes the tip; someone else sees nothing and can't touch it.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000006a002', false);
do $$ begin
  assert (select count(*) from store_tips) = 0, 'outsider sees no tips';
  assert (select count(*) from growth_drafts) = 0, 'outsider sees no drafts';
  assert (select count(*) from outreach_prospects) = 0, 'outsider sees no prospects';
  begin perform public.set_store_tip_status((select v::uuid from ga where k = 'tip'), 'done'); assert false, 'not member';
  exception when insufficient_privilege then null; end;
  begin perform public.decide_growth_draft('00000000-0000-0000-0000-00000006a002', gen_random_uuid(), 'approved'); assert false, 'no grant';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', (select v from ga where k = 'member'), false);
do $$ begin
  assert (select count(*) from store_tips where id = (select v::uuid from ga where k = 'tip')) = 1, 'member sees tip';
  perform public.set_store_tip_status((select v::uuid from ga where k = 'tip'), 'done');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000006a001', false);
do $$ begin
  assert (select count(*) from growth_drafts) >= 1, 'admin reads drafts';
end $$;
reset role;
do $$ begin
  assert (select status from store_tips where id = (select v::uuid from ga where k = 'tip')) = 'done', 'tip done';
  assert public.schema_version() >= 73, 'schema version';
end $$;
