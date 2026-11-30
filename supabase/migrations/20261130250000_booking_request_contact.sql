-- Booking cards show the client's name, email and phone.
-- A signed-in request stores none of those, so look them up here.
-- Apply this file in the Supabase SQL editor.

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
    'client_name', coalesce(nullif(btrim(r.guest_name), ''), nullif(btrim(k.display_name), ''), nullif(btrim(pr.name), ''), nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), nullif(btrim(u.raw_user_meta_data->>'name'), ''), 'Client'),
    'client_email', coalesce(nullif(btrim(r.guest_email), ''), nullif(btrim(u.email), ''), nullif(btrim(pr.email), '')),
    'client_phone', coalesce(nullif(btrim(r.guest_phone), ''), nullif(btrim(pr.phone), ''), nullif(btrim(u.phone), ''), nullif(btrim(u.raw_user_meta_data->>'phone'), '')),
    'client_whatsapp', coalesce(nullif(btrim(r.guest_whatsapp), ''), nullif(btrim(u.raw_user_meta_data->>'whatsapp'), ''), case when pr.whatsapp then nullif(btrim(pr.phone), '') end),
    'tz', a.tz,
    'city_label', a.city_label
  ) order by r.starts_at), '[]'::jsonb)
  from public.booking_requests r
  left join public.account_kinds k on k.user_id = r.client_user_id
  left join public.practitioners pr on pr.user_id = r.client_user_id
  left join auth.users u on u.id = r.client_user_id
  left join public.practitioner_availability a on a.user_id = r.practitioner_id
  where (select auth.uid()) is not null
    and r.practitioner_id = (select auth.uid())
    and r.status in ('requested', 'suggested');
$$;

revoke all on function public.fa_my_booking_requests() from public, anon;
grant execute on function public.fa_my_booking_requests() to authenticated;
