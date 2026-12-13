-- 0059_contact_blocking.sql
-- All communication stays on the platform (founder decision 2026-12-10). Text that another
-- person or the public will read is refused, in the database, when it contains:
--   email   - an email address, a spelled-out one ("jo at gmail dot com") or a mail provider name
--   phone   - a phone number (10+ digits with separators, 7-digit local numbers, spelled digits)
--   link    - a web link (http://, www.) and, in conversations, bare domains (site.com)
--   contact - (conversations) other apps or "text me / call me / my number", @handles
--   payment - paying outside the platform (e-transfer, cash only, payment apps, gift cards...)
-- "Conversations" (strict) = order messages, quotes, return requests, reviews and replies,
-- customer ratings, inspection notes, automatic messages. "Public" = listing title and
-- description, store name and bio, display names. Legacy text is only checked when it changes.
-- The same patterns are mirrored in src/modules/messages/safety.ts for friendly errors; the
-- database is the authority. Refused attempts are counted (kinds only, never the text) and a
-- staff case opens after 3 in a week.

create or replace function app.contact_violations(p_text text, p_strict boolean)
returns text[]
language plpgsql immutable as $$
declare
  t text := lower(coalesce(p_text, ''));
  digits text;
  out text[] := '{}';
  num text := '(zero|oh|one|two|three|four|five|six|seven|eight|nine|zéro|un|deux|trois|quatre|cinq|sept|huit|neuf)';
begin
  if t = '' then return out; end if;
  -- email
  if t ~ '[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}'
     or t ~ '[a-z0-9._%+-]+(\s+|\s*[\[(]\s*)(at|arobase)(\s+|\s*[\])]\s*)[a-z0-9-]+(\s+|\s*[\[(]\s*)(dot|point)(\s+|\s*[\])]\s*)(com|ca|net|org|fr|info)\M'
     or (p_strict and t ~ '\m(gmail|hotmail|outlook|yahoo|icloud|protonmail|sympatico)\M') then
    out := array_append(out, 'email');
  end if;
  -- phone: drop dates and times first so they don't look like numbers
  digits := regexp_replace(regexp_replace(t, '\d{4}-\d{1,2}-\d{1,2}', ' ', 'g'), '\d{1,2}[:h]\d{2}', ' ', 'g');
  if digits ~ '(\d[\s.()/-]{0,3}){9,}\d'
     or digits ~ '(^|[^\d$.,])\d{3}[\s.-]\d{4}($|[^\d])'
     or (p_strict and t ~ ('(' || num || '[\s,.-]+){6,}' || num || '\M')) then
    out := array_append(out, 'phone');
  end if;
  -- links
  if t ~ '(https?://|www\.)[^\s]+' or (p_strict and t ~ '\m[a-z0-9-]{2,}\.(com|ca|net|org|io|ly|me|app|co|link|page|site)\M') then
    out := array_append(out, 'link');
  end if;
  -- contact apps and "reach me elsewhere" (conversations only)
  if p_strict and (
       t ~ '\m(whats\s?app|telegram|snap\s?chat|wechat|viber|kik|messenger)\M'
    or t ~ '\m(call|text|txt|phone|ring|email|e-mail|mail|dm)\s+me\M'
    or t ~ '\mmy\s+(cell|phone|number|email|e-mail|insta|instagram|facebook|fb)\M'
    or t ~ '\m(appel(le|ez)|texte(z)?|écri(s|vez))[\s-]moi\M'
    or t ~ '\mmon\s+(numéro|numero|cellulaire|cell|courriel|insta|facebook)\M'
    or t ~ '(^|\s)@[a-z0-9_.]{3,}') then
    out := array_append(out, 'contact');
  end if;
  -- paying outside the platform
  if t ~ '(e-?transfer|interac|virement|venmo|zelle|cash ?app|paypal|western union|moneygram|wire transfer|bitcoin|crypto|gift ?cards?|cartes?-cadeaux|cash only|comptant seulement|pay (me )?(in )?cash|payer (en )?comptant)' then
    out := array_append(out, 'payment');
  end if;
  return out;
end $$;

-- Trigger: TG_ARGV[0] = 'strict' | 'public', the rest are column names to check.
create or replace function app.guard_contact_text() returns trigger
language plpgsql as $$
declare i int; col text; v_new text; v_old text; kinds text[] := '{}';
begin
  for i in 1 .. tg_nargs - 1 loop
    col := tg_argv[i];
    v_new := to_jsonb(new) ->> col;
    v_old := case when tg_op = 'UPDATE' then to_jsonb(old) ->> col end;
    if v_new is not null and v_new is distinct from v_old then
      kinds := kinds || app.contact_violations(v_new, tg_argv[0] = 'strict');
    end if;
  end loop;
  if array_length(kinds, 1) > 0 then
    raise exception 'contact_details_blocked' using detail = array_to_string(array(select distinct unnest(kinds)), ',');
  end if;
  return new;
end $$;

create trigger order_messages_contact before insert on public.order_messages
  for each row execute function app.guard_contact_text('strict', 'body');
create trigger rental_quotes_contact before insert or update on public.rental_quotes
  for each row execute function app.guard_contact_text('strict', 'message', 'store_note', 'business_name');
create trigger sale_return_requests_contact before insert or update on public.sale_return_requests
  for each row execute function app.guard_contact_text('strict', 'reason', 'store_note');
create trigger store_reviews_contact before insert or update on public.store_reviews
  for each row execute function app.guard_contact_text('strict', 'body', 'vendor_reply');
create trigger customer_ratings_contact before insert or update on public.customer_ratings
  for each row execute function app.guard_contact_text('strict', 'note');
create trigger inspections_contact before insert or update on public.inspections
  for each row execute function app.guard_contact_text('strict', 'condition_notes');
create trigger store_automations_contact before insert or update on public.store_automations
  for each row execute function app.guard_contact_text('strict', 'message');
create trigger products_contact before insert or update on public.products
  for each row execute function app.guard_contact_text('public', 'title', 'description');
create trigger organizations_contact before insert or update on public.organizations
  for each row execute function app.guard_contact_text('public', 'display_name', 'bio');
create trigger profiles_contact before insert or update on public.profiles
  for each row execute function app.guard_contact_text('public', 'display_name');

-- Refused attempts: who and what kind, never the text itself.
create table public.blocked_text_attempts (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  context text not null check (context in ('message', 'quote', 'return', 'review', 'rating', 'inspection', 'automation', 'listing', 'store', 'profile')),
  kinds text[] not null,
  created_at timestamptz not null default now()
);
create index blocked_text_attempts_profile_idx on public.blocked_text_attempts (profile_id, created_at desc);
alter table public.blocked_text_attempts enable row level security;
create policy blocked_text_attempts_staff_read on public.blocked_text_attempts for select using (app.has_staff_role('{support,compliance,admin,super_admin}'));
grant select on public.blocked_text_attempts to authenticated;

create or replace function public.record_blocked_text(p_context text, p_kinds text[])
returns void
language plpgsql security definer set search_path = public as $$
declare v_kinds text[] := array(select k from unnest(coalesce(p_kinds, '{}')) k where k in ('email', 'phone', 'link', 'contact', 'payment'));
begin
  if auth.uid() is null or array_length(v_kinds, 1) is null then return; end if;
  -- At most one row a minute per person, so this can't be used to flood the table.
  if exists (select 1 from blocked_text_attempts where profile_id = auth.uid() and created_at > now() - interval '1 minute') then return; end if;
  insert into blocked_text_attempts (profile_id, context, kinds) values (auth.uid(), p_context, v_kinds);
  if (select count(*) from blocked_text_attempts where profile_id = auth.uid() and created_at > now() - interval '7 days') >= 3 then
    perform public.open_exception_once('trust', 'repeated_contact_sharing', 'low', 'Repeated attempts to share contact details or pay off-platform',
      'profile', auth.uid()::text, 'Check the person''s recent orders and messages; remind them that all contact and payment stays on the platform.',
      jsonb_build_object('attempts_7d', (select count(*) from blocked_text_attempts where profile_id = auth.uid() and created_at > now() - interval '7 days')));
  end if;
end $$;
revoke execute on function public.record_blocked_text(text, text[]) from public, anon;
grant execute on function public.record_blocked_text(text, text[]) to authenticated;
