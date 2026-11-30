-- A signed-in booking has no guest email. The session link trigger
-- only keeps client_user_id when the row's email matches a login.
-- Copy that login email onto the accepted session so the client
-- stays attached. Apply this file in the Supabase SQL editor.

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
  if btrim(coalesce(r.guest_name, '')) <> '' then
    label := btrim(r.guest_name);
  else
    select coalesce(nullif(btrim(k.display_name), ''), 'Client') into label
    from public.account_kinds k where k.user_id = r.client_user_id;
    label := coalesce(label, 'Client');
  end if;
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
  end if;
  return jsonb_build_object('id', r.id, 'client_user_id', r.client_user_id, 'guest_email', r.guest_email);
end;
$$;
