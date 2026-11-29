-- Replace fa_admin_client_preview so the name matches the Client Space screen.
-- display_name is often blank; the screen then uses auth metadata, then the
-- email prefix. Photo stays the account_kinds photo. Same admin-only gate.
-- Apply this in the Supabase SQL editor. Row level security is unchanged.

create or replace function public.fa_admin_client_preview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  admin_id constant uuid := 'fea03ec6-5408-494d-8848-228c34f357de';
  preview_email constant text := 'hypero@interia.pl';
  client_id uuid;
begin
  if (select auth.uid()) is distinct from admin_id then
    return null;
  end if;

  select u.id into client_id
  from auth.users u
  where lower(u.email) = lower(preview_email)
  limit 1;

  return jsonb_build_object(
    'name', coalesce((
      select coalesce(
        nullif(btrim(k.display_name), ''),
        nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
        nullif(split_part(coalesce(u.email, ''), '@', 1), '')
      )
      from auth.users u
      left join public.account_kinds k on k.user_id = u.id
      where u.id = client_id
    ), ''),
    'photo', coalesce((
      select k.photo
      from public.account_kinds k
      where k.user_id = client_id
        and char_length(k.photo) between 1 and 250000
    ), ''),
    'journal', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', n.day,
        'mood', n.mood,
        'body', n.body,
        'created_at', n.created_at
      ) order by n.created_at desc)
      from (
        select day, mood, left(body, 500) as body, created_at
        from public.mood_notes
        where user_id = client_id
        order by created_at desc
        limit 80
      ) n
    ), '[]'::jsonb),
    'favourites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', f.kind,
        'title', f.title,
        'source', f.source,
        'url', f.url
      ) order by f.created_at desc)
      from (
        select kind, title, source, url, created_at
        from public.user_favourites
        where user_id = client_id
        order by created_at desc
        limit 80
      ) f
    ), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'starts_at', s.starts_at,
        'modality', s.modality,
        'tz', s.tz,
        'practitioner_name', s.practitioner_name
      ) order by s.starts_at)
      from (
        select s.starts_at,
               s.modality,
               s.tz,
               coalesce(nullif(btrim(p.practice_name), ''), nullif(btrim(p.name), ''), 'Your practitioner') as practitioner_name
        from public.planned_sessions s
        left join public.practitioners p on p.user_id = s.practitioner_id
        where client_id is not null
          and (
            s.client_user_id = client_id
            or (
              position('@' in coalesce(s.client_email, '')) > 1
              and lower(btrim(s.client_email)) = lower(preview_email)
            )
          )
        order by s.starts_at
        limit 100
      ) s
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.fa_admin_client_preview() from public, anon;
grant execute on function public.fa_admin_client_preview() to authenticated;

comment on function public.fa_admin_client_preview() is
  'Admin-only read of hypero@interia.pl: display name, photo, journal, favourites, booked sessions. No other caller receives a row.';
