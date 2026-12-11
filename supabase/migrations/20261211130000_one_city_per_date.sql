-- A calendar date can belong to at most one location (or be closed) per practitioner.
create or replace function public.fa_one_city_per_day()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1 from public.availability_dates d
    where d.user_id = new.user_id
      and d.day = new.day
      and d.start_min <> new.start_min
      and d.location is distinct from new.location
  ) then
    raise exception 'A date can only belong to one location.' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke all on function public.fa_one_city_per_day() from public, anon, authenticated;

drop trigger if exists availability_dates_one_city on public.availability_dates;
create trigger availability_dates_one_city
  before insert or update on public.availability_dates
  for each row execute function public.fa_one_city_per_day();

-- Saving: the first location given for a date wins; later conflicting rows are skipped.
create or replace function public.fa_save_location_dates(p_locations jsonb, p_dates jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  mins int;
  gap int;
  item jsonb;
  n int := 0;
  lbl text;
  zone text;
  d date;
  a int;
  owner jsonb := '{}'::jsonb;
  key text;
  put text;
begin
  if who is null then
    raise exception 'Sign in to save availability.';
  end if;
  select session_minutes, break_minutes into mins, gap from public.practitioner_availability where user_id = who;
  if mins is null then
    raise exception 'Save your session length first.';
  end if;
  if jsonb_typeof(p_locations) = 'array' then
    delete from public.availability_locations where user_id = who;
    for item in select value from jsonb_array_elements(p_locations) loop
      n := n + 1;
      if n > 6 then
        raise exception 'Up to 6 locations.';
      end if;
      lbl := left(btrim(coalesce(item->>'label', '')), 80);
      zone := left(btrim(coalesce(item->>'tz', '')), 80);
      if lbl = '' then
        continue;
      end if;
      if zone = '' or not exists (select 1 from pg_timezone_names where name = zone) then
        raise exception 'Choose a time zone for %.', lbl;
      end if;
      insert into public.availability_locations (user_id, label, tz, sort)
      values (who, lbl, zone, n - 1)
      on conflict (user_id, label) do update set tz = excluded.tz, sort = excluded.sort;
    end loop;
  end if;
  if jsonb_typeof(p_dates) is distinct from 'array' then
    return;
  end if;
  delete from public.availability_dates where user_id = who and day >= current_date - 1;
  delete from public.availability_dates where user_id = who and day < current_date - 7;
  n := 0;
  for item in select value from jsonb_array_elements(p_dates) loop
    n := n + 1;
    if n > 900 then
      raise exception 'Too many dated times.';
    end if;
    d := (item->>'day')::date;
    a := (item->>'start_min')::int;
    lbl := left(btrim(coalesce(item->>'location', '')), 80);
    if d < current_date - 1 or d > current_date + 35 then
      raise exception 'Choose dates within the next four weeks.';
    end if;
    if a < -1 or a > 1439 or (a >= 0 and a + mins > 1440) then
      raise exception 'Choose a time the session can finish on the same day.';
    end if;
    if a < 0 then
      lbl := '';
    end if;
    key := d::text;
    put := owner->>key;
    if put is not null and put is distinct from lbl then
      continue;
    end if;
    owner := owner || jsonb_build_object(key, lbl);
    if a >= 0 and exists (
      select 1 from public.availability_dates x
      where x.user_id = who and x.day = d and x.start_min >= 0
        and (abs(x.start_min - a) < mins + gap)
    ) then
      continue;
    end if;
    insert into public.availability_dates (user_id, day, start_min, location)
    values (who, d, a, lbl)
    on conflict (user_id, day, start_min) do nothing;
  end loop;
end;
$$;
revoke all on function public.fa_save_location_dates(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.fa_save_location_dates(jsonb, jsonb) to authenticated;
