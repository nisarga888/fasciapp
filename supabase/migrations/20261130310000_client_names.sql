-- A client name for inbox threads, booking requests and the calendar.
-- Order: the name they typed, their profile name, the booking name, then the
-- part of the email before @. Never "FasciApp member" or "Client" when one of
-- those exists. Apply this file in the Supabase SQL editor.

create or replace function public.fa_client_label(p_user uuid, p_booking text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select left(coalesce(
    case when lower(btrim(coalesce(p_booking, ''))) in ('', 'client', 'fasciapp member') then null else btrim(p_booking) end,
    case when lower(btrim(coalesce(k.display_name, ''))) in ('', 'client', 'fasciapp member') then null else btrim(k.display_name) end,
    nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(btrim(u.raw_user_meta_data->>'name'), ''),
    (
      select nullif(btrim(r.guest_name), '')
      from public.booking_requests r
      where r.client_user_id = u.id
        and lower(btrim(coalesce(r.guest_name, ''))) not in ('', 'client', 'fasciapp member')
      order by r.created_at desc
      limit 1
    ),
    nullif(split_part(coalesce(u.email, ''), '@', 1), '')
  ), 80)
  from auth.users u
  left join public.account_kinds k on k.user_id = u.id
  where u.id = p_user;
$$;

revoke all on function public.fa_client_label(uuid, text) from public, anon, authenticated;

insert into public.account_kinds (user_id, kind, display_name)
select u.id, 'client', coalesce(public.fa_client_label(u.id, ''), '')
from auth.users u
where not exists (select 1 from public.account_kinds k where k.user_id = u.id)
  and not exists (
    select 1 from public.practitioners p
    where p.user_id = u.id and p.consent is true and coalesce(p.admin_hidden, false) = false
  )
  and (
    coalesce(u.raw_user_meta_data->>'account_type', '') = 'client'
    or exists (select 1 from public.booking_requests r where r.client_user_id = u.id)
  );

update public.account_kinds k
set display_name = public.fa_client_label(k.user_id, ''),
    updated_at = now()
where k.kind = 'client'
  and btrim(coalesce(k.display_name, '')) = ''
  and coalesce(public.fa_client_label(k.user_id, ''), '') <> '';

update public.booking_requests r
set guest_name = public.fa_client_label(r.client_user_id, '')
where r.client_user_id is not null
  and lower(btrim(coalesce(r.guest_name, ''))) in ('', 'client', 'fasciapp member')
  and coalesce(public.fa_client_label(r.client_user_id, ''), '') <> '';

update public.planned_sessions s
set client_name = public.fa_client_label(s.client_user_id, '')
where s.client_user_id is not null
  and lower(btrim(coalesce(s.client_name, ''))) in ('', 'client', 'fasciapp member')
  and coalesce(public.fa_client_label(s.client_user_id, ''), '') <> '';

update public.messages m
set body = left(public.fa_client_label(m.sender, '') || ' · ' || m.body, 1000)
where left(m.body, 18) = 'Booking request · '
  and coalesce(public.fa_client_label(m.sender, ''), '') <> ''
  and left(m.body, char_length(public.fa_client_label(m.sender, '')) + 3) is distinct from public.fa_client_label(m.sender, '') || ' · ';

create or replace function public.fa_message_clients()
returns table (id uuid, name text, photo text, kind text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  admin_id constant uuid := 'fea03ec6-5408-494d-8848-228c34f357de';
begin
  if me is null then
    return;
  end if;
  if me is distinct from admin_id
     and not exists (
       select 1 from public.account_kinds k
       where k.user_id = me and k.kind = 'practitioner'
     )
     and not exists (
       select 1 from public.practitioners p
       where p.user_id = me
         and p.consent is true
         and coalesce(p.admin_hidden, false) = false
     ) then
    return;
  end if;

  return query
  select
    k.user_id,
    coalesce(public.fa_client_label(k.user_id, ''), ''),
    public.fa_profile_photo(k.photo),
    'client'::text
  from public.account_kinds k
  where k.kind = 'client'
    and k.user_id is distinct from me
    and not exists (
      select 1 from public.practitioners p
      where p.user_id = k.user_id
        and coalesce(p.admin_hidden, false)
    );
end;
$$;

revoke all on function public.fa_message_clients() from public, anon;
grant execute on function public.fa_message_clients() to authenticated;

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
  returning booking_requests.id into id;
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
    || case when btrim(coalesce(p_modality, '')) <> '' then ' · ' || left(btrim(p_modality), 80) else '' end
    || case when btrim(coalesce(p_note, '')) <> '' then E'\n' || left(btrim(p_note), 500) else '' end, 1000);
  insert into public.messages (sender, recipient, body) values (who, p_practitioner, body);
  return id;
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
    'tz', a.tz,
    'city_label', a.city_label
  ) order by r.starts_at), '[]'::jsonb)
  from public.booking_requests r
  left join public.practitioners pr on pr.user_id = r.client_user_id
  left join auth.users u on u.id = r.client_user_id
  left join public.practitioner_availability a on a.user_id = r.practitioner_id
  where (select auth.uid()) is not null
    and r.practitioner_id = (select auth.uid())
    and r.status in ('requested', 'suggested');
$$;

revoke all on function public.fa_my_booking_requests() from public, anon;
grant execute on function public.fa_my_booking_requests() to authenticated;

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
  select a.tz into zone from public.practitioner_availability a where a.user_id = who;
  zone := coalesce(nullif(zone, ''), 'UTC');
  label := coalesce(public.fa_client_label(r.client_user_id, r.guest_name), nullif(btrim(r.guest_name), ''), 'Client');
  if r.client_user_id is not null and btrim(coalesce(r.guest_email, '')) = '' then
    select u.email into mail from auth.users u where u.id = r.client_user_id;
  end if;
  mail := coalesce(nullif(btrim(r.guest_email), ''), nullif(btrim(coalesce(mail, '')), ''));
  reach := coalesce(nullif(r.guest_phone, ''), nullif(r.guest_whatsapp, ''));
  insert into public.planned_sessions (
    practitioner_id, client_name, client_email, client_phone, client_user_id,
    starts_at, tz, time_basis, modality, note, reminder, client_remind
  ) values (
    who,
    left(label, 80),
    mail,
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
  else
    perform public.fa_queue_guest_mail(r.id, 'accept');
  end if;
  return jsonb_build_object('id', r.id, 'client_user_id', r.client_user_id, 'guest_email', r.guest_email);
end;
$$;
