-- Start times step by the session length plus the break, from 09:00,
-- and the session must finish by 19:00. 60 min with no break is 09:00–18:00.
-- 60 min with a 15 min break is 09:00, 10:15, 11:30, and so on.
-- Apply this file in the Supabase SQL editor.

alter table public.availability_slots drop constraint if exists availability_slots_start_chk;
alter table public.availability_slots
  add constraint availability_slots_start_chk
  check (start_min between 540 and 1080 and start_min % 15 = 0);

insert into public.availability_slots (user_id, weekday, start_min)
select distinct s.user_id, s.weekday, g.picked
from public.availability_slots s
join lateral (
  select gs.start_min as picked
  from public.practitioner_availability a
  cross join lateral generate_series(540, 1140, a.session_minutes + a.break_minutes) as gs(start_min)
  where a.user_id = s.user_id
    and gs.start_min + a.session_minutes <= 1140
  order by abs(gs.start_min - s.start_min), gs.start_min
  limit 1
) g on true
on conflict (user_id, weekday, start_min) do nothing;

delete from public.availability_slots s
using public.practitioner_availability a
where a.user_id = s.user_id
  and (
    (s.start_min - 540) % (a.session_minutes + a.break_minutes) <> 0
    or s.start_min + a.session_minutes > 1140
  );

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
    where (s.start_min - 540) % (a.session_minutes + a.break_minutes) = 0
      and s.start_min + a.session_minutes <= 1140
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
  picked int;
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
      if wd < 0 or wd > 6 or a < 540 or a > 1080 then
        raise exception 'Choose one of the start times shown.';
      end if;
      select gs.start_min into picked
      from generate_series(540, 1140, p_minutes + p_break) as gs(start_min)
      where gs.start_min + p_minutes <= 1140
      order by abs(gs.start_min - a), gs.start_min
      limit 1;
      if picked is null then
        raise exception 'Choose one of the start times shown.';
      end if;
      insert into public.availability_slots (user_id, weekday, start_min)
      values (who, wd, picked)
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
