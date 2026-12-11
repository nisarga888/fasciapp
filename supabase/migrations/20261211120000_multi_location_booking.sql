-- Multi-location, date-specific availability (next 4 weeks), imported busy times,
-- the booking location on requests and sessions, and a private calendar feed token.
-- Weekly hours stay as they are. A day with dated times replaces the weekly hours for that day.
-- Without dated times, the weekly hours belong to the primary (first) location.

create table if not exists public.availability_locations (
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  tz text not null check (char_length(tz) between 1 and 80),
  sort smallint not null default 0 check (sort between 0 and 9),
  primary key (user_id, label)
);

-- start_min = -1 marks a day as closed (no weekly fallback that day).
create table if not exists public.availability_dates (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  start_min smallint not null check (start_min between -1 and 1439),
  location text not null default '' check (char_length(location) <= 80),
  primary key (user_id, day, start_min)
);

create table if not exists public.busy_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  source text not null default 'ics' check (source in ('ics', 'manual')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '14 days')
);
create index if not exists busy_blocks_user_time on public.busy_blocks (user_id, starts_at);

create table if not exists public.calendar_feeds (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

alter table public.availability_locations enable row level security;
alter table public.availability_dates enable row level security;
alter table public.busy_blocks enable row level security;
alter table public.calendar_feeds enable row level security;

drop policy if exists availability_locations_owner on public.availability_locations;
create policy availability_locations_owner on public.availability_locations for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists availability_dates_owner on public.availability_dates;
create policy availability_dates_owner on public.availability_dates for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists busy_blocks_owner on public.busy_blocks;
create policy busy_blocks_owner on public.busy_blocks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists calendar_feeds_owner_read on public.calendar_feeds;
create policy calendar_feeds_owner_read on public.calendar_feeds for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.availability_locations from public, anon, authenticated;
revoke all on table public.availability_dates from public, anon, authenticated;
revoke all on table public.busy_blocks from public, anon, authenticated;
revoke all on table public.calendar_feeds from public, anon, authenticated;
grant select, insert, update, delete on table public.availability_locations to authenticated;
grant select, insert, update, delete on table public.availability_dates to authenticated;
grant select, insert, update, delete on table public.busy_blocks to authenticated;
grant select on table public.calendar_feeds to authenticated;

alter table public.booking_requests add column if not exists location text check (location is null or char_length(location) <= 80);
alter table public.planned_sessions add column if not exists location text check (location is null or char_length(location) <= 80);

-- Time zone for a country with a single zone. Null when unknown or several zones.
create or replace function public.fa_guess_tz(p_country text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case lower(btrim(coalesce(p_country, '')))
    when 'france' then 'Europe/Paris' when 'ireland' then 'Europe/Dublin' when 'spain' then 'Europe/Madrid'
    when 'portugal' then 'Europe/Lisbon' when 'united kingdom' then 'Europe/London' when 'uk' then 'Europe/London'
    when 'england' then 'Europe/London' when 'scotland' then 'Europe/London' when 'wales' then 'Europe/London'
    when 'germany' then 'Europe/Berlin' when 'austria' then 'Europe/Vienna' when 'switzerland' then 'Europe/Zurich'
    when 'italy' then 'Europe/Rome' when 'netherlands' then 'Europe/Amsterdam' when 'belgium' then 'Europe/Brussels'
    when 'luxembourg' then 'Europe/Luxembourg' when 'denmark' then 'Europe/Copenhagen' when 'norway' then 'Europe/Oslo'
    when 'sweden' then 'Europe/Stockholm' when 'finland' then 'Europe/Helsinki' when 'estonia' then 'Europe/Tallinn'
    when 'latvia' then 'Europe/Riga' when 'lithuania' then 'Europe/Vilnius' when 'poland' then 'Europe/Warsaw'
    when 'czechia' then 'Europe/Prague' when 'czech republic' then 'Europe/Prague' when 'slovakia' then 'Europe/Bratislava'
    when 'hungary' then 'Europe/Budapest' when 'slovenia' then 'Europe/Ljubljana' when 'croatia' then 'Europe/Zagreb'
    when 'greece' then 'Europe/Athens' when 'cyprus' then 'Asia/Nicosia' when 'malta' then 'Europe/Malta'
    when 'romania' then 'Europe/Bucharest' when 'bulgaria' then 'Europe/Sofia' when 'serbia' then 'Europe/Belgrade'
    when 'iceland' then 'Atlantic/Reykjavik' when 'ukraine' then 'Europe/Kyiv' when 'turkey' then 'Europe/Istanbul'
    when 'israel' then 'Asia/Jerusalem' when 'united arab emirates' then 'Asia/Dubai' when 'india' then 'Asia/Kolkata'
    when 'japan' then 'Asia/Tokyo' when 'singapore' then 'Asia/Singapore' when 'thailand' then 'Asia/Bangkok'
    when 'new zealand' then 'Pacific/Auckland' when 'south africa' then 'Africa/Johannesburg'
    when 'argentina' then 'America/Argentina/Buenos_Aires' when 'colombia' then 'America/Bogota'
    when 'peru' then 'America/Lima' when 'chile' then 'America/Santiago' when 'costa rica' then 'America/Costa_Rica'
    else null end;
$$;

-- Booking locations: saved ones first; otherwise the cities on the public profile.
create or replace function public.fa_booking_locations(p_user uuid)
returns table(label text, tz text, sort int)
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
    select left(u.city, 80) as label,
      case when row_number() over (order by u.o) = 1 then coalesce((select tz from avail), public.fa_guess_tz(u.country), 'UTC')
           else coalesce(public.fa_guess_tz(u.country), (select tz from avail), 'UTC') end as tz,
      (row_number() over (order by u.o) - 1)::int as sort
    from uniq u
  ),
  fallback as (
    select left(btrim(a.city_label), 80) as label, a.tz, 0 as sort
    from avail a
    where btrim(coalesce(a.city_label, '')) <> ''
  )
  select s.label, s.tz, s.sort from saved s
  union all
  select d.label, d.tz, d.sort from derived d where not exists (select 1 from saved)
  union all
  select f.label, f.tz, f.sort from fallback f where not exists (select 1 from saved) and not exists (select 1 from derived)
  order by 3, 1
  limit 6;
$$;

-- Open start times with their location for the next 28 days.
create or replace function public.fa_open_slots_at(p_user uuid)
returns table(starts_at timestamptz, location text, tz text)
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
  locs as (
    select l.label, l.tz, l.sort from public.fa_booking_locations(p_user) l
  ),
  prim as (
    select coalesce((select l.label from locs l order by l.sort limit 1), '') as label,
      coalesce((select l.tz from locs l order by l.sort limit 1), a.tz) as tz
    from avail a
  ),
  dated as (
    select d.day, d.start_min, d.location
    from public.availability_dates d
    where d.user_id = p_user
      and d.day between current_date - 2 and current_date + 31
  ),
  days as (
    select g::date as day
    from avail a,
    generate_series((now() at time zone a.tz)::date, (now() at time zone a.tz)::date + 28, interval '1 day') as g
  ),
  weekly as (
    select ((days.day + make_interval(mins => s.start_min)) at time zone a.tz) as starts_at,
      prim.label as location, a.tz as tz
    from days
    join avail a on true
    join prim on true
    join public.availability_slots s
      on s.user_id = a.user_id
     and s.weekday = (extract(isodow from days.day)::int - 1)
    where s.start_min >= 0
      and s.start_min + a.session_minutes <= 1440
      and not exists (select 1 from dated x where x.day = days.day)
      and not exists (
        select 1 from public.availability_slots earlier
        where earlier.user_id = s.user_id
          and earlier.weekday = s.weekday
          and earlier.start_min < s.start_min
          and s.start_min - earlier.start_min < a.session_minutes + a.break_minutes
      )
  ),
  dated_slots as (
    select ((d.day + make_interval(mins => d.start_min)) at time zone coalesce(l.tz, prim.tz)) as starts_at,
      coalesce(l.label, prim.label) as location,
      coalesce(l.tz, prim.tz) as tz
    from dated d
    join avail a on true
    join prim on true
    left join locs l on l.label = d.location
    where d.start_min >= 0
      and d.start_min + a.session_minutes <= 1440
  ),
  raw as (
    select w.starts_at, w.location, w.tz from weekly w
    union all
    select ds.starts_at, ds.location, ds.tz from dated_slots ds
  ),
  free as (
    select distinct on (r.starts_at) r.starts_at, r.location, r.tz
    from raw r
    join avail a on true
    where r.starts_at >= now() + interval '12 hours'
      and r.starts_at < now() + interval '28 days'
      and not exists (
        select 1 from public.planned_sessions p
        where p.practitioner_id = p_user
          and p.cancelled_at is null
          and p.starts_at < r.starts_at + make_interval(mins => a.session_minutes + a.break_minutes)
          and r.starts_at < p.starts_at + make_interval(mins => a.session_minutes + a.break_minutes)
      )
      and not exists (
        select 1 from public.booking_requests b
        where b.practitioner_id = p_user
          and b.status in ('requested', 'accepted')
          and b.starts_at < r.starts_at + make_interval(mins => a.session_minutes + a.break_minutes)
          and r.starts_at < b.starts_at + make_interval(mins => b.session_minutes + a.break_minutes)
      )
      and not exists (
        select 1 from public.busy_blocks k
        where k.user_id = p_user
          and k.starts_at < r.starts_at + make_interval(mins => a.session_minutes)
          and r.starts_at < k.ends_at
      )
    order by r.starts_at
  )
  select o.starts_at, o.location, o.tz from free o order by 1 limit 400;
$$;

-- Same signature as before, so booking checks keep working.
create or replace function public.fa_open_slots(p_user uuid)
returns table(starts_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select s.starts_at from public.fa_open_slots_at(p_user) s order by 1;
$$;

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
  select coalesce(jsonb_agg(jsonb_build_object('label', l.label, 'tz', l.tz) order by l.sort, l.label), '[]'::jsonb)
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
  select coalesce(jsonb_agg(jsonb_build_object('label', l.label, 'tz', l.tz) order by l.sort, l.label), '[]'::jsonb)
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

-- Save the location list and every dated time from yesterday on.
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
  delete from public.availability_dates where user_id = who and day >= current_date - 1;
  delete from public.availability_dates where user_id = who and day < current_date - 7;
  n := 0;
  if jsonb_typeof(p_dates) = 'array' then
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
      insert into public.availability_dates (user_id, day, start_min, location)
      values (who, d, a, case when a < 0 then '' else lbl end)
      on conflict (user_id, day, start_min) do update set location = excluded.location;
    end loop;
  end if;
  -- One place per day, and no overlapping times.
  delete from public.availability_dates x
  where x.user_id = who and x.start_min >= 0
    and exists (
      select 1 from public.availability_dates y
      where y.user_id = who and y.day = x.day and y.start_min >= 0
        and y.start_min < x.start_min
        and (x.start_min - y.start_min < mins + gap or y.location <> x.location)
    );
  delete from public.availability_dates x
  where x.user_id = who and x.start_min = -1
    and exists (select 1 from public.availability_dates y where y.user_id = who and y.day = x.day and y.start_min >= 0);
end;
$$;

-- Replace imported busy times with a fresh set (an empty list clears them).
create or replace function public.fa_save_busy(p_blocks jsonb)
returns int
language plpgsql
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  item jsonb;
  n int := 0;
  s timestamptz;
  e timestamptz;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  delete from public.busy_blocks where user_id = who and source = 'ics';
  if jsonb_typeof(p_blocks) <> 'array' then
    return 0;
  end if;
  for item in select value from jsonb_array_elements(p_blocks) loop
    s := (item->>'s')::timestamptz;
    e := (item->>'e')::timestamptz;
    if s is null or e is null or e <= s or e - s > interval '14 days' then
      continue;
    end if;
    if e < now() or s > now() + interval '60 days' then
      continue;
    end if;
    n := n + 1;
    if n > 600 then
      exit;
    end if;
    insert into public.busy_blocks (user_id, starts_at, ends_at, source) values (who, s, e, 'ics');
  end loop;
  return least(n, 600);
end;
$$;

-- Private calendar feed token. p_rotate makes a new link and stops the old one.
create or replace function public.fa_calendar_feed(p_rotate boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  tok text;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  if not coalesce(p_rotate, false) then
    select token into tok from public.calendar_feeds where user_id = who;
    if tok is not null then
      return tok;
    end if;
  end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.calendar_feeds (user_id, token, created_at) values (who, tok, now())
  on conflict (user_id) do update set token = excluded.token, created_at = now();
  return tok;
end;
$$;

-- Keep the booking location on each request.
create or replace function public.fa_booking_request_location()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.location is null then
    select nullif(s.location, '') into new.location
    from public.fa_open_slots_at(new.practitioner_id) s
    where s.starts_at = new.starts_at
    limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists booking_request_location on public.booking_requests;
create trigger booking_request_location before insert on public.booking_requests
  for each row execute function public.fa_booking_request_location();

create or replace function public.fa_place_booking(p_practitioner uuid, p_starts timestamptz, p_modality text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  mins int;
  id uuid;
  body text;
  label text;
  place text;
begin
  if who is null then
    raise exception 'Sign in to request a session.';
  end if;
  if who = p_practitioner then
    raise exception 'That is your own calendar.';
  end if;
  select a.session_minutes into mins from public.practitioner_availability a where a.user_id = p_practitioner;
  if mins is null then
    raise exception 'This practitioner is not taking requests.';
  end if;
  if not exists (select 1 from public.fa_open_slots(p_practitioner) s where s.starts_at = p_starts) then
    raise exception 'That time was just taken.';
  end if;
  label := coalesce(public.fa_client_label(who, ''), '');
  insert into public.booking_requests (practitioner_id, client_user_id, guest_name, starts_at, session_minutes, modality, note)
  values (p_practitioner, who, label, p_starts, mins, left(btrim(coalesce(p_modality, '')), 80), left(btrim(coalesce(p_note, '')), 500))
  returning booking_requests.id, booking_requests.location into id, place;
  if label <> '' then
    insert into public.account_kinds (user_id, kind, display_name)
    values (who, 'client', label)
    on conflict (user_id) do update
      set display_name = case
            when btrim(coalesce(public.account_kinds.display_name, '')) = '' then excluded.display_name
            else public.account_kinds.display_name
          end,
          updated_at = now()
      where public.account_kinds.kind = 'client';
  end if;
  body := left(case when label <> '' then label || ' · ' else '' end
    || 'Booking request · ' || to_char(p_starts at time zone 'UTC', 'Dy DD Mon HH24:MI') || ' UTC · ' || mins || ' min'
    || case when coalesce(place, '') <> '' then ' · ' || place else '' end
    || case when btrim(coalesce(p_modality, '')) <> '' then ' · ' || left(btrim(p_modality), 80) else '' end
    || case when btrim(coalesce(p_note, '')) <> '' then E'\n' || left(btrim(p_note), 500) else '' end, 1000);
  insert into public.messages (sender, recipient, body) values (who, p_practitioner, body);
  return id;
end;
$$;

create or replace function public.fa_accept_booking(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  r public.booking_requests;
  zone text;
  label text;
  body text;
  reach text;
  mail text;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  select * into r from public.booking_requests
  where id = p_id and practitioner_id = who and status = 'requested'
  for update;
  if r.id is null then
    raise exception 'That request is no longer open.';
  end if;
  select l.tz into zone from public.fa_booking_locations(who) l where l.label = r.location limit 1;
  if zone is null then
    select a.tz into zone from public.practitioner_availability a where a.user_id = who;
  end if;
  zone := coalesce(nullif(zone, ''), 'UTC');
  label := coalesce(public.fa_client_label(r.client_user_id, r.guest_name), nullif(btrim(r.guest_name), ''), 'Client');
  if r.client_user_id is not null and btrim(coalesce(r.guest_email, '')) = '' then
    select u.email into mail from auth.users u where u.id = r.client_user_id;
  end if;
  mail := coalesce(nullif(btrim(r.guest_email), ''), nullif(btrim(coalesce(mail, '')), ''));
  reach := coalesce(nullif(r.guest_phone, ''), nullif(r.guest_whatsapp, ''));
  insert into public.planned_sessions (
    practitioner_id, client_name, client_email, client_phone, client_user_id,
    starts_at, tz, time_basis, modality, note, reminder, client_remind, location
  ) values (
    who, left(label, 80), mail, reach, r.client_user_id,
    r.starts_at, zone, 'zone', nullif(r.modality, ''), nullif(r.note, ''), 'none', false, r.location
  );
  update public.booking_requests set status = 'accepted' where id = r.id;
  if r.client_user_id is not null then
    body := left('Your session request is accepted · ' || to_char(r.starts_at at time zone zone, 'Dy DD Mon HH24:MI')
      || ' · ' || r.session_minutes || ' min'
      || case when coalesce(r.location, '') <> '' then ' · ' || r.location else '' end, 1000);
    insert into public.messages (sender, recipient, body) values (who, r.client_user_id, body);
  else
    perform public.fa_queue_guest_mail(r.id, 'accept');
  end if;
  return jsonb_build_object('id', r.id, 'client_user_id', r.client_user_id, 'guest_email', r.guest_email);
end;
$$;

create or replace function public.fa_my_booking_requests()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'starts_at', r.starts_at,
    'session_minutes', r.session_minutes,
    'modality', r.modality,
    'note', r.note,
    'status', r.status,
    'guest_name', r.guest_name,
    'guest_email', r.guest_email,
    'guest_phone', r.guest_phone,
    'guest_whatsapp', r.guest_whatsapp,
    'client_user_id', r.client_user_id,
    'client_name', coalesce(public.fa_client_label(r.client_user_id, r.guest_name), nullif(btrim(r.guest_name), ''), 'Client'),
    'client_email', coalesce(nullif(btrim(r.guest_email), ''), nullif(btrim(u.email), ''), nullif(btrim(pr.email), '')),
    'client_phone', coalesce(nullif(btrim(r.guest_phone), ''), nullif(btrim(pr.phone), ''), nullif(btrim(u.phone), ''), nullif(btrim(u.raw_user_meta_data->>'phone'), '')),
    'client_whatsapp', coalesce(nullif(btrim(r.guest_whatsapp), ''), nullif(btrim(u.raw_user_meta_data->>'whatsapp'), ''), case when pr.whatsapp then nullif(btrim(pr.phone), '') end),
    'tz', coalesce((select l.tz from public.fa_booking_locations(r.practitioner_id) l where l.label = r.location limit 1), a.tz),
    'city_label', coalesce(nullif(r.location, ''), a.city_label),
    'location', r.location
  ) order by r.starts_at), '[]'::jsonb)
  from public.booking_requests r
  left join public.practitioners pr on pr.user_id = r.client_user_id
  left join auth.users u on u.id = r.client_user_id
  left join public.practitioner_availability a on a.user_id = r.practitioner_id
  where (select auth.uid()) is not null
    and r.practitioner_id = (select auth.uid())
    and r.status in ('requested', 'suggested');
$$;

drop function if exists public.fa_my_booked_sessions();
create function public.fa_my_booked_sessions()
returns table(id uuid, starts_at timestamptz, modality text, tz text, practitioner_name text, practitioner_id uuid, request_kind text, request_status text, proposed_starts_at timestamptz, location text)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         s.starts_at,
         s.modality,
         s.tz,
         coalesce(nullif(btrim(p.practice_name), ''), nullif(btrim(p.name), ''), 'Your practitioner'),
         s.practitioner_id,
         req.kind,
         req.status,
         req.proposed_starts_at,
         s.location
  from public.planned_sessions s
  left join public.practitioners p on p.user_id = s.practitioner_id
  left join lateral (
    select r.kind, r.status, r.proposed_starts_at
    from public.session_requests r
    where r.session_id = s.id and r.status = 'pending'
    limit 1
  ) req on true
  where (select auth.uid()) is not null
    and s.cancelled_at is null
    and s.starts_at > now()
    and (
      s.client_user_id = (select auth.uid())
      or (
        s.client_user_id is null
        and position('@' in coalesce(s.client_email, '')) > 1
        and lower(btrim(s.client_email)) = lower(btrim(coalesce((select auth.jwt() ->> 'email'), '')))
      )
    )
  order by s.starts_at;
$$;

revoke all on function public.fa_my_booked_sessions() from public, anon;
grant execute on function public.fa_my_booked_sessions() to authenticated;
revoke all on function public.fa_guess_tz(text) from public, anon, authenticated;
grant execute on function public.fa_guess_tz(text) to anon, authenticated, service_role;
revoke all on function public.fa_booking_locations(uuid) from public, anon, authenticated;
grant execute on function public.fa_booking_locations(uuid) to anon, authenticated, service_role;
revoke all on function public.fa_open_slots_at(uuid) from public, anon, authenticated;
grant execute on function public.fa_open_slots_at(uuid) to anon, authenticated, service_role;
revoke all on function public.fa_open_slots(uuid) from public, anon, authenticated;
grant execute on function public.fa_open_slots(uuid) to anon, authenticated, service_role;
revoke all on function public.fa_booking_offer(uuid) from public, anon, authenticated;
grant execute on function public.fa_booking_offer(uuid) to anon, authenticated;
revoke all on function public.fa_my_availability() from public, anon, authenticated;
grant execute on function public.fa_my_availability() to authenticated;
revoke all on function public.fa_save_location_dates(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.fa_save_location_dates(jsonb, jsonb) to authenticated;
revoke all on function public.fa_save_busy(jsonb) from public, anon, authenticated;
grant execute on function public.fa_save_busy(jsonb) to authenticated;
revoke all on function public.fa_calendar_feed(boolean) from public, anon, authenticated;
grant execute on function public.fa_calendar_feed(boolean) to authenticated;
revoke all on function public.fa_booking_request_location() from public, anon, authenticated;
revoke all on function public.fa_place_booking(uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.fa_place_booking(uuid, timestamptz, text, text) to authenticated;
revoke all on function public.fa_accept_booking(uuid) from public, anon, authenticated;
grant execute on function public.fa_accept_booking(uuid) to authenticated;
revoke all on function public.fa_my_booking_requests() from public, anon;
grant execute on function public.fa_my_booking_requests() to authenticated;
