-- Lets a signed-in person switch the site language (English / French) from the header.
-- A definer function so only preferred_locale changes (staff profiles can't be edited
-- through the profiles update policy, and no other column is touched here).
create or replace function public.set_preferred_locale(p_locale text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_locale not in ('en-CA', 'fr-CA') then raise exception 'invalid_locale'; end if;
  update profiles set preferred_locale = p_locale where id = auth.uid();
end $$;

revoke execute on function public.set_preferred_locale(text) from public, anon;
grant execute on function public.set_preferred_locale(text) to authenticated;
