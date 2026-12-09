-- Rental availability per day for a published listing.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a7', 'avail@example.test');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a7', false);
create temp table av (k text primary key, v text);
do $$
declare v_org uuid; r record;
begin
  v_org := public.create_vendor_organization('individual', 'Saint John Party', null, 'sj-party', '{rental}',
    '5 King St', null, 'Saint John', 'NB', 'E2L 1G1');
  select * into r from public.save_listing(v_org, null, 'party-event', 'Folding chair', '', 'good', null, null,
    array[v_org || '/chair.webp'], '{"daily_rate_cents": 300, "min_rental_days": 2}', null, 3, true);
  insert into av values ('code', r.share_code), ('product', r.product_id);
end $$;
reset role;

-- Two chairs booked for 2030-06-10 to 06-12 (local Atlantic time)
select app.reserve_pool(ip.id, 2, 'rental',
  tstzrange('2030-06-10 00:00 America/Moncton'::timestamptz, '2030-06-12 00:00 America/Moncton'::timestamptz))
from public.inventory_pools ip where ip.product_id = (select v::uuid from av where k = 'product');

grant select on av to anon;
set role anon;
do $$
declare v_code text := (select v from av where k = 'code');
begin
  assert (select available from public.listing_availability(v_code, '2030-06-09', 5) where day = '2030-06-09') = 3, 'free before';
  assert (select available from public.listing_availability(v_code, '2030-06-09', 5) where day = '2030-06-10') = 1, 'two booked';
  assert (select available from public.listing_availability(v_code, '2030-06-09', 5) where day = '2030-06-11') = 1, 'still booked';
  assert (select available from public.listing_availability(v_code, '2030-06-09', 5) where day = '2030-06-12') = 3, 'free after';
  assert (select count(*) from public.listing_availability('NOTACODE', '2030-06-09', 5)) = 0, 'unknown listing';
  assert (select min_rental_days from public.public_listings where share_code = v_code) = 2, 'rental terms public';
  begin
    perform public.listing_availability(v_code, '2030-06-09', 500);
    raise exception 'expected days_out_of_range';
  exception when raise_exception then if sqlerrm <> 'days_out_of_range' then raise; end if;
  end;
end $$;
reset role;
\echo 'availability invariants passed'
