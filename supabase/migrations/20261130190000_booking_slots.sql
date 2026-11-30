-- Availability is a list of start times in the practitioner's own time zone,
-- not a from-to range. Existing ranges become the hourly starts they implied.
-- Apply this file in the Supabase SQL editor.

create table if not exists public.availability_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.practitioner_availability (user_id) on delete cascade,
  weekday smallint not null,
  start_min smallint not null,
  constraint availability_slots_day_chk check (weekday between 0 and 6),
  constraint availability_slots_start_chk check (start_min between 480 and 1080 and start_min % 60 = 0),
  constraint availability_slots_unique unique (user_id, weekday, start_min)
);

insert into public.availability_slots (user_id, weekday, start_min)
select distinct h.user_id,
  h.weekday,
  h.start_min + n.step * (a.session_minutes + a.break_minutes)
from public.availability_hours h
join public.practitioner_availability a on a.user_id = h.user_id
join lateral generate_series(0, 16) as n(step) on true
where h.start_min + n.step * (a.session_minutes + a.break_minutes) + a.session_minutes <= h.end_min
  and (h.start_min + n.step * (a.session_minutes + a.break_minutes)) between 480 and 1080
  and ((h.start_min + n.step * (a.session_minutes + a.break_minutes)) % 60) = 0
on conflict (user_id, weekday, start_min) do nothing;

alter table public.availability_slots enable row level security;

drop policy if exists availability_slots_owner on public.availability_slots;
create policy availability_slots_owner on public.availability_slots
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.availability_slots from public, anon, authenticated;
grant select, insert, update, delete on table public.availability_slots to authenticated;

create or replace function public.fa_open_slots(p_user uuid)
returns table (starts_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with avail as (
    select a.user_id, a.session_minutes, a.tz
    from public.practitioner_availability a
    where a.user_id = p_user
  ),
  days as (
    select d::date as day
    from avail a,
    generate_series(
      (now() at time zone a.tz)::date,
      (now() at time zone a.tz)::date + 28,
      interval '1 day'
    ) as d
  ),
  raw as (
    select ((days.day + make_interval(mins => s.start_min)) at time zone a.tz) as starts_at,
      a.session_minutes
    from days
    join avail a on true
    join public.availability_slots s
      on s.user_id = a.user_id
     and s.weekday = (extract(isodow from days.day)::int - 1)
  )
  select r.starts_at
  from raw r
  join avail a on true
  where r.starts_at >= now() + interval '12 hours'
    and r.starts_at < now() + interval '28 days'
    and not exists (
      select 1 from public.planned_sessions s
      where s.practitioner_id = p_user
        and s.starts_at < r.starts_at + make_interval(mins => a.session_minutes)
        and s.starts_at + make_interval(mins => a.session_minutes) > r.starts_at
    )
    and not exists (
      select 1 from public.booking_requests b
      where b.practitioner_id = p_user
        and b.status in ('requested', 'accepted')
        and b.starts_at < r.starts_at + make_interval(mins => a.session_minutes)
        and b.starts_at + make_interval(mins => b.session_minutes) > r.starts_at
    )
  order by 1
  limit 240;
$$;

create or replace function public.fa_my_availability()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  row public.practitioner_availability;
  slots jsonb;
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  select * into row from public.practitioner_availability where user_id = (select auth.uid());
  if row.user_id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('weekday', s.weekday, 'start_min', s.start_min) order by s.weekday, s.start_min), '[]'::jsonb)
    into slots
  from public.availability_slots s
  where s.user_id = (select auth.uid());
  return jsonb_build_object(
    'session_minutes', row.session_minutes,
    'break_minutes', row.break_minutes,
    'tz', row.tz,
    'city_label', row.city_label,
    'slots', slots
  );
end;
$$;

create or replace function public.fa_save_availability(p_minutes int, p_break int, p_tz text, p_city text, p_hours jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  item jsonb;
  n int := 0;
  wd int;
  a int;
begin
  if who is null then
    raise exception 'Sign in to save availability.';
  end if;
  if p_minutes not in (60, 90) or p_break not in (0, 15, 30) then
    raise exception 'Choose 60 or 90 minutes, and a break of none, 15 or 30.';
  end if;
  if p_tz is null or char_length(btrim(p_tz)) < 1 or char_length(p_tz) > 80 then
    raise exception 'Choose a time zone.';
  end if;
  insert into public.practitioner_availability (user_id, session_minutes, break_minutes, tz, city_label, updated_at)
  values (who, p_minutes, p_break, left(btrim(p_tz), 80), left(btrim(coalesce(p_city, '')), 80), now())
  on conflict (user_id) do update
    set session_minutes = excluded.session_minutes,
        break_minutes = excluded.break_minutes,
        tz = excluded.tz,
        city_label = excluded.city_label,
        updated_at = now();
  delete from public.availability_slots where user_id = who;
  if jsonb_typeof(p_hours) = 'array' then
    for item in select value from jsonb_array_elements(p_hours) loop
      n := n + 1;
      if n > 80 then
        raise exception 'Too many start times.';
      end if;
      wd := (item->>'weekday')::int;
      a := (item->>'start_min')::int;
      if wd < 0 or wd > 6 or a < 480 or a > 1080 or a % 60 <> 0 then
        raise exception 'Choose a start time from 08:00 to 18:00.';
      end if;
      insert into public.availability_slots (user_id, weekday, start_min)
      values (who, wd, a)
      on conflict (user_id, weekday, start_min) do nothing;
    end loop;
  end if;
end;
$$;

drop table if exists public.availability_hours;
