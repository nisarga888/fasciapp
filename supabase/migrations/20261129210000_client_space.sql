-- Client Space accounts, and a read-only view of sessions booked for that person.
-- account_kinds is the source of truth for kind = 'client' | 'practitioner'.
-- user metadata is only a sign-up hint. It is not used in these policies.
-- The app keeps working if this migration is not applied yet.
--
-- Hiding a listing: fa_force_visible sets consent from admin_hidden, and a
-- signed-in user cannot clear admin_hidden. Setting admin_hidden hides the
-- row from the public map and leaves the row in place.

create table if not exists public.account_kinds (
  user_id uuid primary key references auth.users (id) on delete cascade,
  kind text not null,
  display_name text not null default '',
  photo text not null default '',
  updated_at timestamptz not null default now(),
  constraint account_kinds_kind_chk check (kind in ('client', 'practitioner')),
  constraint account_kinds_name_chk check (char_length(display_name) <= 80),
  constraint account_kinds_photo_chk check (char_length(photo) <= 250000)
);

alter table public.account_kinds enable row level security;

drop policy if exists account_kinds_select on public.account_kinds;
create policy account_kinds_select on public.account_kinds
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists account_kinds_insert on public.account_kinds;
create policy account_kinds_insert on public.account_kinds
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists account_kinds_update on public.account_kinds;
create policy account_kinds_update on public.account_kinds
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.account_kinds from public, anon, authenticated;
grant select, insert, update on table public.account_kinds to authenticated;

alter table public.planned_sessions
  add column if not exists client_user_id uuid;

comment on column public.planned_sessions.client_user_id is
  'Set only by fa_link_session_client from client_email. Clients read their sessions through fa_my_booked_sessions.';

create index if not exists planned_sessions_client_user_idx
  on public.planned_sessions (client_user_id)
  where client_user_id is not null;

create index if not exists planned_sessions_client_email_idx
  on public.planned_sessions (lower(btrim(client_email)))
  where client_email is not null and btrim(client_email) <> '';

grant insert (client_user_id), update (client_user_id)
  on table public.planned_sessions to authenticated;

-- Overwrites any client_user_id a practitioner sends. The email on the booking is the link.
create or replace function public.fa_link_session_client()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid;
begin
  new.client_user_id := null;
  if new.client_email is not null and position('@' in btrim(new.client_email)) > 1 then
    select u.id into who
    from auth.users u
    where lower(u.email) = lower(btrim(new.client_email))
    limit 1;
    new.client_user_id := who;
  end if;
  return new;
end;
$$;

drop trigger if exists fa_link_session_client on public.planned_sessions;
create trigger fa_link_session_client
  before insert or update of client_email, client_user_id
  on public.planned_sessions
  for each row
  execute function public.fa_link_session_client();

revoke all on function public.fa_link_session_client() from public, anon;
grant execute on function public.fa_link_session_client() to authenticated;

update public.planned_sessions s
set client_user_id = u.id
from auth.users u
where s.client_email is not null
  and position('@' in btrim(s.client_email)) > 1
  and lower(btrim(s.client_email)) = lower(u.email)
  and s.client_user_id is distinct from u.id;

-- Narrow columns only: no practitioner notes, phones, or other clients' rows.
create or replace function public.fa_my_booked_sessions()
returns table (
  id uuid,
  starts_at timestamptz,
  modality text,
  tz text,
  practitioner_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         s.starts_at,
         s.modality,
         s.tz,
         coalesce(nullif(btrim(p.practice_name), ''), nullif(btrim(p.name), ''), 'Your practitioner')
  from public.planned_sessions s
  left join public.practitioners p on p.user_id = s.practitioner_id
  where (select auth.uid()) is not null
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

-- Convert the practitioner test account into Client Space.
-- The listing row is kept. admin_hidden unpublishes it (consent follows that flag).
do $$
declare
  uid uuid;
begin
  select u.id into uid
  from auth.users u
  where lower(u.email) = lower('hypero@interia.pl')
  limit 1;
  if uid is null then
    raise notice 'no auth user for hypero@interia.pl; client conversion skipped';
    return;
  end if;
  insert into public.account_kinds (user_id, kind, display_name, photo)
  select uid,
         'client',
         left(coalesce(p.name, ''), 80),
         case when char_length(coalesce(p.photo, '')) between 1 and 250000 then p.photo else '' end
  from public.practitioners p
  where p.user_id = uid
  on conflict (user_id) do update
    set kind = 'client',
        display_name = case
          when public.account_kinds.display_name = '' then excluded.display_name
          else public.account_kinds.display_name
        end,
        photo = case
          when public.account_kinds.photo = '' then excluded.photo
          else public.account_kinds.photo
        end,
        updated_at = now();
  insert into public.account_kinds (user_id, kind)
  values (uid, 'client')
  on conflict (user_id) do update
    set kind = 'client',
        updated_at = now();
  update public.practitioners
  set admin_hidden = true
  where user_id = uid;
  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"account_type":"client"}'::jsonb
  where id = uid;
end;
$$;
