-- A guest request needs an email, a WhatsApp number, or a phone number.
-- The news box is stored as they left it. Existing WhatsApp numbers stay WhatsApp.
-- Apply this file in the Supabase SQL editor.

alter table public.booking_requests
  add column if not exists guest_whatsapp text not null default '',
  add column if not exists newsletter_opt_in boolean not null default false,
  add column if not exists newsletter_opt_in_at timestamptz;

alter table public.booking_requests drop constraint if exists booking_requests_whatsapp_chk;
alter table public.booking_requests
  add constraint booking_requests_whatsapp_chk check (char_length(guest_whatsapp) <= 40);

update public.booking_requests
set guest_whatsapp = guest_phone
where guest_whatsapp = '' and guest_phone <> '';

update public.booking_requests
set guest_phone = ''
where guest_phone <> '' and guest_phone = guest_whatsapp;

drop function if exists public.fa_place_guest_booking(uuid, timestamptz, text, text, text, text, text);

create or replace function public.fa_place_guest_booking(
  p_practitioner uuid,
  p_starts timestamptz,
  p_modality text,
  p_note text,
  p_name text,
  p_email text,
  p_phone text,
  p_whatsapp text,
  p_news boolean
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
  whatsapp text := left(btrim(coalesce(p_whatsapp, '')), 40);
  opt_in boolean := coalesce(p_news, false);
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'no';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 then
    raise exception 'Add your name.';
  end if;
  if mail = '' and phone = '' and whatsapp = '' then
    raise exception 'Add an email, a WhatsApp number, or a phone number.';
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
  insert into public.booking_requests (
    practitioner_id, guest_name, guest_email, guest_phone, guest_whatsapp,
    starts_at, session_minutes, modality, note, newsletter_opt_in, newsletter_opt_in_at
  ) values (
    p_practitioner, left(btrim(p_name), 80), mail, phone, whatsapp,
    p_starts, mins, left(btrim(coalesce(p_modality, '')), 80), left(btrim(coalesce(p_note, '')), 500),
    opt_in, case when opt_in then now() else null end
  )
  returning booking_requests.id into id;
  return id;
end;
$$;

revoke all on function public.fa_place_guest_booking(uuid, timestamptz, text, text, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.fa_place_guest_booking(uuid, timestamptz, text, text, text, text, text, text, boolean) to service_role;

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
    'guest_whatsapp', r.guest_whatsapp,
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
  reach text;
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
  reach := coalesce(nullif(r.guest_phone, ''), nullif(r.guest_whatsapp, ''));
  insert into public.planned_sessions (
    practitioner_id, client_name, client_email, client_phone, client_user_id,
    starts_at, tz, time_basis, modality, note, reminder, client_remind
  ) values (
    who,
    left(label, 80),
    nullif(r.guest_email, ''),
    reach,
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
