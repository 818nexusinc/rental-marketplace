-- Content: staff-only writes, published-only reads, collections.
\set ON_ERROR_STOP on
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000c0601', 'content@admin.test', now());
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000c0601', 'Content Admin') on conflict (id) do nothing;
insert into staff_roles (profile_id, role) values ('00000000-0000-0000-0000-0000000c0601', 'admin');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  begin perform public.save_site_setting('theme', '"winter"'); assert false, 'non-staff'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c0601', false);
do $$ begin
  perform public.save_site_page(null, 'post', 'first-post', 'First post', 'Premier billet', 'Hello', 'Bonjour', null, null, true);
  perform public.save_site_page(null, 'page', 'draft-page', 'Draft', 'Brouillon', '', '', null, null, false);
  perform public.save_faq(null, '', 'How do deposits work?', 'Comment fonctionnent les dépôts?', 'Held, not charged.', 'Retenu, non débité.', 0::smallint, true);
  perform public.save_collection(null, 'new-arrivals', 'New arrivals', 'Nouveautés', null, null, 'newest', '{}', null, true, 0::smallint, true);
  perform public.save_site_setting('theme', '"winter"');
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  assert (select count(*) from site_pages where slug in ('first-post', 'draft-page')) = 1, 'drafts hidden';
  assert (select value from site_settings where key = 'theme') = '"winter"', 'theme';
  assert (select count(*) from public.collection_codes('new-arrivals', 5)) between 1 and 5, 'collection has listings';
  begin insert into faqs (question_en, question_fr, answer_en, answer_fr) values ('xxxxx', 'xxxxx', 'x', 'x'); assert false, 'anon write';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'content invariants passed';
