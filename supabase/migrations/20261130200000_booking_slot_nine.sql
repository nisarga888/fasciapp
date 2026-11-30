-- Start times are 09:00 through 18:00. Drop any 08:00 that was saved.
-- Apply this file in the Supabase SQL editor.

delete from public.availability_slots where start_min < 540;

alter table public.availability_slots drop constraint if exists availability_slots_start_chk;
alter table public.availability_slots
  add constraint availability_slots_start_chk
  check (start_min between 540 and 1080 and start_min % 60 = 0);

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
      if wd < 0 or wd > 6 or a < 540 or a > 1080 or a % 60 <> 0 then
        raise exception 'Choose a start time from 09:00 to 18:00.';
      end if;
      insert into public.availability_slots (user_id, weekday, start_min)
      values (who, wd, a)
      on conflict (user_id, weekday, start_min) do nothing;
    end loop;
  end if;
end;
$$;
