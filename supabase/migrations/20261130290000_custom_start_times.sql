-- A practitioner can add any start time, not only the 09:00–18:00 grid.
-- The session still has to finish the same day, and a later start that
-- overlaps an earlier one (session length plus break) is not offered.
-- Apply this file in the Supabase SQL editor. Existing slots are left as they are.

alter table public.availability_slots drop constraint if exists availability_slots_start_chk;
alter table public.availability_slots
  add constraint availability_slots_start_chk
  check (start_min between 0 and 1439);

create or replace function public.fa_open_slots(p_user uuid)
returns table (starts_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with avail as (
    select a.user_id, a.session_minutes, a.break_minutes, a.tz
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
      a.session_minutes,
      a.break_minutes
    from days
    join avail a on true
    join public.availability_slots s
      on s.user_id = a.user_id
     and s.weekday = (extract(isodow from days.day)::int - 1)
    where s.start_min >= 0
      and s.start_min + a.session_minutes <= 1440
      and not exists (
        select 1 from public.availability_slots earlier
        where earlier.user_id = s.user_id
          and earlier.weekday = s.weekday
          and earlier.start_min < s.start_min
          and s.start_min - earlier.start_min < a.session_minutes + a.break_minutes
      )
  )
  select r.starts_at
  from raw r
  where r.starts_at >= now() + interval '12 hours'
    and r.starts_at < now() + interval '28 days'
    and not exists (
      select 1 from public.planned_sessions p
      where p.practitioner_id = p_user
        and p.cancelled_at is null
        and p.starts_at < r.starts_at + make_interval(mins => r.session_minutes + r.break_minutes)
        and r.starts_at < p.starts_at + make_interval(mins => r.session_minutes + r.break_minutes)
    )
    and not exists (
      select 1 from public.booking_requests b
      where b.practitioner_id = p_user
        and b.status in ('requested', 'accepted')
        and b.starts_at < r.starts_at + make_interval(mins => r.session_minutes + r.break_minutes)
        and r.starts_at < b.starts_at + make_interval(mins => b.session_minutes + r.break_minutes)
    )
  order by 1
  limit 240;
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
      if wd < 0 or wd > 6 or a < 0 or a > 1439 or a + p_minutes > 1440 then
        raise exception 'Choose a time the session can finish on the same day.';
      end if;
      insert into public.availability_slots (user_id, weekday, start_min)
      values (who, wd, a)
      on conflict (user_id, weekday, start_min) do nothing;
    end loop;
  end if;
  delete from public.availability_slots s
  where s.user_id = who
    and exists (
      select 1 from public.availability_slots earlier
      where earlier.user_id = s.user_id
        and earlier.weekday = s.weekday
        and earlier.start_min < s.start_min
        and s.start_min - earlier.start_min < p_minutes + p_break
    );
end;
$$;
