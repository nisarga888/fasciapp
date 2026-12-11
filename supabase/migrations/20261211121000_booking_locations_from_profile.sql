-- Booking locations always follow the public profile (so new cities show up),
-- with any saved time zone per location taking priority. Adds the country for labels.
drop function if exists public.fa_booking_locations(uuid);
create function public.fa_booking_locations(p_user uuid)
returns table(label text, tz text, sort int, country text)
language sql
stable
security definer
set search_path = public
as $$
  with avail as (
    select a.tz, a.city_label from public.practitioner_availability a where a.user_id = p_user
  ),
  saved as (
    select l.label, l.tz, l.sort::int as sort
    from public.availability_locations l where l.user_id = p_user
  ),
  prof as (
    select p.city, p.country, p.locations
    from public.practitioners p
    where p.user_id = p_user
    order by p.created_at
    limit 1
  ),
  raw as (
    select btrim(e.l->>'city') as city, btrim(e.l->>'country') as country, e.o::int as o
    from prof, jsonb_array_elements(case when jsonb_typeof(prof.locations) = 'array' then prof.locations else '[]'::jsonb end) with ordinality as e(l, o)
    union all
    select btrim(prof.city), btrim(prof.country), 0
    from prof
    where not (jsonb_typeof(prof.locations) = 'array' and jsonb_array_length(prof.locations) > 0)
  ),
  uniq as (
    select distinct on (lower(r.city)) r.city, r.country, r.o
    from raw r
    where coalesce(r.city, '') <> ''
    order by lower(r.city), r.o
  ),
  derived as (
    select left(u.city, 80) as label, coalesce(u.country, '') as country,
      case when row_number() over (order by u.o) = 1 then coalesce((select tz from avail), public.fa_guess_tz(u.country), 'UTC')
           else coalesce(public.fa_guess_tz(u.country), (select tz from avail), 'UTC') end as tz,
      (row_number() over (order by u.o) - 1)::int as sort
    from uniq u
  ),
  listed as (
    select d.label, coalesce((select s.tz from saved s where lower(s.label) = lower(d.label) limit 1), d.tz) as tz, d.sort, d.country
    from derived d
  ),
  fallback as (
    select left(btrim(a.city_label), 80) as label, a.tz, 0 as sort, '' as country
    from avail a
    where btrim(coalesce(a.city_label, '')) <> ''
  )
  select x.label, x.tz, x.sort, x.country from listed x
  union all
  select s.label, s.tz, s.sort, '' from saved s where not exists (select 1 from listed)
  union all
  select f.label, f.tz, f.sort, f.country from fallback f where not exists (select 1 from listed) and not exists (select 1 from saved)
  order by 3, 1
  limit 6;
$$;
revoke all on function public.fa_booking_locations(uuid) from public, anon, authenticated;
grant execute on function public.fa_booking_locations(uuid) to anon, authenticated, service_role;

create or replace function public.fa_booking_offer(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  row public.practitioner_availability;
  slots jsonb;
  times jsonb;
  places jsonb;
begin
  select * into row from public.practitioner_availability where user_id = p_user;
  if row.user_id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(s.starts_at order by s.starts_at), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('t', s.starts_at, 'loc', s.location) order by s.starts_at), '[]'::jsonb)
    into slots, times
  from public.fa_open_slots_at(p_user) s;
  select coalesce(jsonb_agg(jsonb_build_object('label', l.label, 'tz', l.tz, 'country', l.country) order by l.sort, l.label), '[]'::jsonb)
    into places
  from public.fa_booking_locations(p_user) l;
  return jsonb_build_object(
    'session_minutes', row.session_minutes,
    'tz', row.tz,
    'city_label', row.city_label,
    'slots', slots,
    'times', times,
    'locations', places
  );
end;
$$;

create or replace function public.fa_my_availability()
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  row public.practitioner_availability;
  slots jsonb;
  places jsonb;
  dates jsonb;
  busy jsonb;
begin
  if who is null then
    return null;
  end if;
  select * into row from public.practitioner_availability where user_id = who;
  if row.user_id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('weekday', s.weekday, 'start_min', s.start_min) order by s.weekday, s.start_min), '[]'::jsonb)
    into slots
  from public.availability_slots s
  where s.user_id = who;
  select coalesce(jsonb_agg(jsonb_build_object('label', l.label, 'tz', l.tz, 'country', l.country) order by l.sort, l.label), '[]'::jsonb)
    into places
  from public.fa_booking_locations(who) l;
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'start_min', d.start_min, 'location', d.location) order by d.day, d.start_min), '[]'::jsonb)
    into dates
  from public.availability_dates d
  where d.user_id = who and d.day >= current_date - 1;
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'starts_at', b.starts_at, 'ends_at', b.ends_at) order by b.starts_at), '[]'::jsonb)
    into busy
  from public.busy_blocks b
  where b.user_id = who and b.ends_at > now();
  return jsonb_build_object(
    'session_minutes', row.session_minutes,
    'break_minutes', row.break_minutes,
    'tz', row.tz,
    'city_label', row.city_label,
    'slots', slots,
    'locations', places,
    'dates', dates,
    'busy', busy
  );
end;
$$;
