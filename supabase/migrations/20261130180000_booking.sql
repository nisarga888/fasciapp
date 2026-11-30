-- Practitioner availability and session requests.
-- A client or guest can ask for an open time. The practitioner accepts it
-- into the existing calendar. Only that practitioner can read the requests.
-- Apply this file in the Supabase SQL editor. The app still runs without it.

create table if not exists public.practitioner_availability (
  user_id uuid primary key references auth.users (id) on delete cascade,
  session_minutes smallint not null default 60,
  break_minutes smallint not null default 0,
  tz text not null default 'UTC',
  city_label text not null default '',
  updated_at timestamptz not null default now(),
  constraint availability_minutes_chk check (session_minutes in (60, 90)),
  constraint availability_break_chk check (break_minutes in (0, 15, 30)),
  constraint availability_tz_chk check (char_length(tz) between 1 and 80),
  constraint availability_city_chk check (char_length(city_label) <= 80)
);

create table if not exists public.availability_hours (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.practitioner_availability (user_id) on delete cascade,
  weekday smallint not null,
  start_min smallint not null,
  end_min smallint not null,
  constraint availability_hours_day_chk check (weekday between 0 and 6),
  constraint availability_hours_span_chk check (start_min >= 0 and end_min <= 1440 and end_min > start_min)
);

create index if not exists availability_hours_user_idx
  on public.availability_hours (user_id, weekday, start_min);

create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references auth.users (id) on delete cascade,
  client_user_id uuid references auth.users (id) on delete set null,
  guest_name text not null default '',
  guest_email text not null default '',
  guest_phone text not null default '',
  starts_at timestamptz not null,
  session_minutes smallint not null,
  modality text not null default '',
  note text not null default '',
  status text not null default 'requested',
  created_at timestamptz not null default now(),
  constraint booking_requests_minutes_chk check (session_minutes in (60, 90)),
  constraint booking_requests_name_chk check (char_length(guest_name) <= 80),
  constraint booking_requests_email_chk check (char_length(guest_email) <= 120),
  constraint booking_requests_phone_chk check (char_length(guest_phone) <= 40),
  constraint booking_requests_modality_chk check (char_length(modality) <= 80),
  constraint booking_requests_note_chk check (char_length(note) <= 500),
  constraint booking_requests_status_chk check (status in ('requested', 'accepted', 'suggested', 'closed'))
);

create unique index if not exists booking_requests_open_slot
  on public.booking_requests (practitioner_id, starts_at)
  where status in ('requested', 'accepted');

create index if not exists booking_requests_practitioner_idx
  on public.booking_requests (practitioner_id, created_at desc);

create table if not exists public.booking_rate (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists booking_rate_ip_idx
  on public.booking_rate (ip_hash, created_at desc);

alter table public.practitioner_availability enable row level security;
alter table public.availability_hours enable row level security;
alter table public.booking_requests enable row level security;
alter table public.booking_rate enable row level security;

drop policy if exists availability_owner on public.practitioner_availability;
create policy availability_owner on public.practitioner_availability
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists availability_hours_owner on public.availability_hours;
create policy availability_hours_owner on public.availability_hours
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists booking_requests_practitioner on public.booking_requests;
create policy booking_requests_practitioner on public.booking_requests
  for select to authenticated
  using ((select auth.uid()) = practitioner_id);

drop policy if exists booking_requests_practitioner_update on public.booking_requests;
create policy booking_requests_practitioner_update on public.booking_requests
  for update to authenticated
  using ((select auth.uid()) = practitioner_id)
  with check ((select auth.uid()) = practitioner_id);

revoke all on table public.practitioner_availability from public, anon, authenticated;
revoke all on table public.availability_hours from public, anon, authenticated;
revoke all on table public.booking_requests from public, anon, authenticated;
revoke all on table public.booking_rate from public, anon, authenticated;
grant select, insert, update, delete on table public.practitioner_availability to authenticated;
grant select, insert, update, delete on table public.availability_hours to authenticated;
grant select, update on table public.booking_requests to authenticated;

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
    select
      ((days.day + make_interval(mins => h.start_min + n.step * (a.session_minutes + a.break_minutes))) at time zone a.tz) as starts_at,
      a.session_minutes
    from days
    join avail a on true
    join public.availability_hours h
      on h.user_id = a.user_id
     and h.weekday = (extract(isodow from days.day)::int - 1)
    join lateral generate_series(0, 16) as n(step) on true
    where h.start_min + n.step * (a.session_minutes + a.break_minutes) + a.session_minutes <= h.end_min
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
begin
  select * into row from public.practitioner_availability where user_id = p_user;
  if row.user_id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(s.starts_at order by s.starts_at), '[]'::jsonb)
    into slots
  from public.fa_open_slots(p_user) s;
  return jsonb_build_object(
    'session_minutes', row.session_minutes,
    'tz', row.tz,
    'city_label', row.city_label,
    'slots', slots
  );
end;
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
  hours jsonb;
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  select * into row from public.practitioner_availability where user_id = (select auth.uid());
  if row.user_id is null then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('weekday', h.weekday, 'start_min', h.start_min, 'end_min', h.end_min) order by h.weekday, h.start_min), '[]'::jsonb)
    into hours
  from public.availability_hours h
  where h.user_id = (select auth.uid());
  return jsonb_build_object(
    'session_minutes', row.session_minutes,
    'break_minutes', row.break_minutes,
    'tz', row.tz,
    'city_label', row.city_label,
    'hours', hours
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
  b int;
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
  delete from public.availability_hours where user_id = who;
  if jsonb_typeof(p_hours) = 'array' then
    for item in select value from jsonb_array_elements(p_hours) loop
      n := n + 1;
      if n > 21 then
        raise exception 'Too many time ranges.';
      end if;
      wd := (item->>'weekday')::int;
      a := (item->>'start_min')::int;
      b := (item->>'end_min')::int;
      if wd < 0 or wd > 6 or a < 0 or b > 1440 or b <= a then
        raise exception 'Check the hours for each day.';
      end if;
      insert into public.availability_hours (user_id, weekday, start_min, end_min)
      values (who, wd, a, b);
    end loop;
  end if;
end;
$$;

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
  insert into public.booking_requests (practitioner_id, client_user_id, starts_at, session_minutes, modality, note)
  values (p_practitioner, who, p_starts, mins, left(btrim(coalesce(p_modality, '')), 80), left(btrim(coalesce(p_note, '')), 500))
  returning booking_requests.id into id;
  body := left('Booking request · ' || to_char(p_starts at time zone 'UTC', 'Dy DD Mon HH24:MI') || ' UTC · ' || mins || ' min'
    || case when btrim(coalesce(p_modality, '')) <> '' then ' · ' || left(btrim(p_modality), 80) else '' end
    || case when btrim(coalesce(p_note, '')) <> '' then E'\n' || left(btrim(p_note), 500) else '' end, 1000);
  insert into public.messages (sender, recipient, body) values (who, p_practitioner, body);
  return id;
end;
$$;

create or replace function public.fa_place_guest_booking(
  p_practitioner uuid,
  p_starts timestamptz,
  p_modality text,
  p_note text,
  p_name text,
  p_email text,
  p_phone text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  mins int;
  id uuid;
  mail text := left(btrim(coalesce(p_email, '')), 120);
  phone text := left(btrim(coalesce(p_phone, '')), 40);
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'no';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 then
    raise exception 'Add your name.';
  end if;
  if mail = '' and phone = '' then
    raise exception 'Add an email or a WhatsApp number.';
  end if;
  if mail <> '' and mail !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email does not look right.';
  end if;
  select a.session_minutes into mins from public.practitioner_availability a where a.user_id = p_practitioner;
  if mins is null then
    raise exception 'This practitioner is not taking requests.';
  end if;
  if not exists (select 1 from public.fa_open_slots(p_practitioner) s where s.starts_at = p_starts) then
    raise exception 'That time was just taken.';
  end if;
  insert into public.booking_requests (practitioner_id, guest_name, guest_email, guest_phone, starts_at, session_minutes, modality, note)
  values (p_practitioner, left(btrim(p_name), 80), mail, phone, p_starts, mins, left(btrim(coalesce(p_modality, '')), 80), left(btrim(coalesce(p_note, '')), 500))
  returning booking_requests.id into id;
  return id;
end;
$$;

create or replace function public.fa_my_booking_requests()
returns jsonb
language sql
stable
security invoker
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
    'client_user_id', r.client_user_id
  ) order by r.starts_at), '[]'::jsonb)
  from public.booking_requests r
  where r.practitioner_id = (select auth.uid())
    and r.status in ('requested', 'suggested');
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
  select a.tz into zone from public.practitioner_availability a where a.user_id = who;
  zone := coalesce(nullif(zone, ''), 'UTC');
  if btrim(coalesce(r.guest_name, '')) <> '' then
    label := btrim(r.guest_name);
  else
    select coalesce(nullif(btrim(k.display_name), ''), 'Client') into label
    from public.account_kinds k where k.user_id = r.client_user_id;
    label := coalesce(label, 'Client');
  end if;
  insert into public.planned_sessions (
    practitioner_id, client_name, client_email, client_phone, client_user_id,
    starts_at, tz, time_basis, modality, note, reminder, client_remind
  ) values (
    who,
    left(label, 80),
    nullif(r.guest_email, ''),
    nullif(r.guest_phone, ''),
    r.client_user_id,
    r.starts_at,
    zone,
    'zone',
    nullif(r.modality, ''),
    nullif(r.note, ''),
    'none',
    false
  );
  update public.booking_requests set status = 'accepted' where id = r.id;
  if r.client_user_id is not null then
    body := left('Your session request is accepted · ' || to_char(r.starts_at at time zone zone, 'Dy DD Mon HH24:MI')
      || ' · ' || r.session_minutes || ' min', 1000);
    insert into public.messages (sender, recipient, body) values (who, r.client_user_id, body);
  end if;
  return jsonb_build_object('id', r.id, 'client_user_id', r.client_user_id, 'guest_email', r.guest_email);
end;
$$;

create or replace function public.fa_suggest_booking(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.booking_requests
  set status = 'suggested'
  where id = p_id
    and practitioner_id = (select auth.uid())
    and status = 'requested';
end;
$$;

revoke all on function public.fa_open_slots(uuid) from public, anon, authenticated;
revoke all on function public.fa_booking_offer(uuid) from public, anon, authenticated;
revoke all on function public.fa_my_availability() from public, anon, authenticated;
revoke all on function public.fa_save_availability(int, int, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.fa_place_booking(uuid, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.fa_place_guest_booking(uuid, timestamptz, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.fa_my_booking_requests() from public, anon, authenticated;
revoke all on function public.fa_accept_booking(uuid) from public, anon, authenticated;
revoke all on function public.fa_suggest_booking(uuid) from public, anon, authenticated;

grant execute on function public.fa_open_slots(uuid) to anon, authenticated, service_role;
grant execute on function public.fa_booking_offer(uuid) to anon, authenticated;
grant execute on function public.fa_my_availability() to authenticated;
grant execute on function public.fa_save_availability(int, int, text, text, jsonb) to authenticated;
grant execute on function public.fa_place_booking(uuid, timestamptz, text, text) to authenticated;
grant execute on function public.fa_place_guest_booking(uuid, timestamptz, text, text, text, text, text) to service_role;
grant execute on function public.fa_my_booking_requests() to authenticated;
grant execute on function public.fa_accept_booking(uuid) to authenticated;
grant execute on function public.fa_suggest_booking(uuid) to authenticated;
