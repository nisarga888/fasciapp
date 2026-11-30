-- Email a client when their practitioner writes, accepts, or suggests a time.
-- At most three notes to the same person within five minutes.
-- A booking still saves if the mail call fails.
-- Apply this file in the Supabase SQL editor, then redeploy message-push.

create table if not exists private.client_mail_sent (
  dedupe text primary key,
  sender uuid not null,
  target text not null,
  sent_at timestamptz not null default now()
);

revoke all on table private.client_mail_sent from public, anon, authenticated;

create index if not exists client_mail_sent_recent_idx
  on private.client_mail_sent (sender, target, sent_at desc);

create or replace function public.fa_client_mail_allow(p_sender uuid, p_target text, p_dedupe text)
returns boolean
language plpgsql
security definer
set search_path = public, private
as $$
declare
  n int;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    return false;
  end if;
  if p_sender is null or btrim(coalesce(p_target, '')) = '' or btrim(coalesce(p_dedupe, '')) = '' then
    return false;
  end if;
  if exists (select 1 from private.client_mail_sent s where s.dedupe = p_dedupe) then
    return false;
  end if;
  select count(*) into n
  from private.client_mail_sent s
  where s.sender = p_sender
    and s.target = lower(btrim(p_target))
    and s.sent_at > now() - interval '5 minutes';
  if n >= 3 then
    return false;
  end if;
  insert into private.client_mail_sent (dedupe, sender, target)
  values (p_dedupe, p_sender, lower(btrim(p_target)));
  return true;
end;
$$;

revoke all on function public.fa_client_mail_allow(uuid, text, text) from public, anon, authenticated;
grant execute on function public.fa_client_mail_allow(uuid, text, text) to service_role;

create or replace function public.fa_queue_guest_mail(p_booking uuid, p_verb text)
returns void
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  r public.booking_requests;
  secret text;
begin
  if p_verb not in ('accept', 'suggest') then
    return;
  end if;
  select * into r from public.booking_requests where id = p_booking;
  if r.id is null or r.client_user_id is not null or btrim(coalesce(r.guest_email, '')) = '' then
    return;
  end if;
  if (select auth.uid()) is distinct from r.practitioner_id then
    return;
  end if;
  select c.hook_secret into secret from private.push_config c where c.id = 1;
  if secret is null or secret = '' then
    return;
  end if;
  perform net.http_post(
    url := 'https://smgccthvratixddwfhmu.supabase.co/functions/v1/message-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
    body := jsonb_build_object('guest', true, 'booking', r.id, 'verb', p_verb, 'sender', r.practitioner_id)
  );
exception when others then
  return;
end;
$$;

revoke all on function public.fa_queue_guest_mail(uuid, text) from public, anon, authenticated;
grant execute on function public.fa_queue_guest_mail(uuid, text) to authenticated;

create or replace function public.fa_suggest_booking(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.booking_requests;
  zone text;
  body text;
begin
  update public.booking_requests
  set status = 'suggested'
  where id = p_id
    and practitioner_id = (select auth.uid())
    and status = 'requested'
  returning * into r;
  if r.id is null then
    return;
  end if;
  if r.client_user_id is not null then
    select a.tz into zone from public.practitioner_availability a where a.user_id = r.practitioner_id;
    zone := coalesce(nullif(zone, ''), 'UTC');
    body := left('Could we find another time? This request was for '
      || to_char(r.starts_at at time zone zone, 'Dy DD Mon YYYY, HH24:MI')
      || ' · ' || r.session_minutes || ' min'
      || case when btrim(coalesce(r.modality, '')) <> '' then ' · ' || r.modality else '' end, 1000);
    insert into public.messages (sender, recipient, body)
    values ((select auth.uid()), r.client_user_id, body);
  else
    perform public.fa_queue_guest_mail(r.id, 'suggest');
  end if;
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
  else
    perform public.fa_queue_guest_mail(r.id, 'accept');
  end if;
  return jsonb_build_object('id', r.id, 'client_user_id', r.client_user_id, 'guest_email', r.guest_email);
end;
$$;
