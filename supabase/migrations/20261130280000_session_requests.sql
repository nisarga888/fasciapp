-- A client can ask to move or cancel a booked session.
-- The practitioner accepts or declines. Accept updates the session.
-- The ask and the decision are also inbox messages, so the existing
-- message-push hook emails the other person. Past and cancelled
-- sessions stay off the client's calendar.

alter table public.planned_sessions
  add column if not exists cancelled_at timestamptz;

comment on column public.planned_sessions.cancelled_at is
  'Set when the practitioner accepts a cancellation. The session stays in the table and drops off both calendars.';

alter table public.messages
  add column if not exists session_id uuid;

alter table public.messages
  drop constraint if exists messages_session_fk;

alter table public.messages
  add constraint messages_session_fk
  foreign key (session_id) references public.planned_sessions (id) on delete set null;

create index if not exists messages_session_idx
  on public.messages (session_id)
  where session_id is not null;

create table if not exists public.session_requests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.planned_sessions (id) on delete cascade,
  practitioner_id uuid not null,
  client_user_id uuid not null,
  kind text not null,
  proposed_starts_at timestamptz,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint session_requests_kind_chk check (kind in ('change', 'cancel')),
  constraint session_requests_status_chk check (status in ('pending', 'accepted', 'declined'))
);

create unique index if not exists session_requests_one_pending
  on public.session_requests (session_id)
  where status = 'pending';

alter table public.session_requests enable row level security;

drop policy if exists session_requests_read on public.session_requests;
create policy session_requests_read on public.session_requests
  for select to authenticated
  using ((select auth.uid()) = practitioner_id or (select auth.uid()) = client_user_id);

revoke all on table public.session_requests from public, anon;
grant select on table public.session_requests to authenticated;

create or replace function public.fa_ask_session(p_session uuid, p_kind text, p_starts timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  s public.planned_sessions;
  email text := lower(btrim(coalesce((select auth.jwt() ->> 'email'), '')));
  zone text;
  body text;
  when_txt text;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  if p_kind not in ('change', 'cancel') then
    raise exception 'Choose change or cancel.';
  end if;
  select * into s from public.planned_sessions where id = p_session for update;
  if s.id is null or s.cancelled_at is not null or s.practitioner_id is null then
    raise exception 'That session is not open.';
  end if;
  if s.client_user_id is distinct from who then
    if s.client_user_id is not null
      or email = ''
      or lower(btrim(coalesce(s.client_email, ''))) is distinct from email then
      raise exception 'That session is not yours.';
    end if;
    update public.planned_sessions set client_user_id = who where id = s.id;
    s.client_user_id := who;
  end if;
  if s.starts_at <= now() then
    raise exception 'That session has already started.';
  end if;
  if exists (
    select 1 from public.session_requests r
    where r.session_id = s.id and r.status = 'pending'
  ) then
    raise exception 'You already asked about this session.';
  end if;
  zone := coalesce(nullif(btrim(s.tz), ''), 'UTC');
  if p_kind = 'change' then
    if p_starts is null or p_starts <= now() then
      raise exception 'Pick a future time.';
    end if;
    when_txt := to_char(p_starts at time zone zone, 'Dy DD Mon YYYY, HH24:MI');
    body := left('Please change our session to ' || when_txt || '.', 1000);
  else
    when_txt := to_char(s.starts_at at time zone zone, 'Dy DD Mon YYYY, HH24:MI');
    body := left('Please cancel our session on ' || when_txt || '.', 1000);
    p_starts := null;
  end if;
  insert into public.session_requests (session_id, practitioner_id, client_user_id, kind, proposed_starts_at)
  values (s.id, s.practitioner_id, who, p_kind, p_starts);
  insert into public.messages (sender, recipient, body, session_id)
  values (who, s.practitioner_id, body, s.id);
end;
$$;

revoke all on function public.fa_ask_session(uuid, text, timestamptz) from public, anon;
grant execute on function public.fa_ask_session(uuid, text, timestamptz) to authenticated;

create or replace function public.fa_decide_session(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid := (select auth.uid());
  r public.session_requests;
  s public.planned_sessions;
  zone text;
  body text;
  when_txt text;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  select * into r from public.session_requests where id = p_id and status = 'pending' for update;
  if r.id is null then
    raise exception 'That request is no longer open.';
  end if;
  select * into s from public.planned_sessions where id = r.session_id for update;
  if s.id is null or s.practitioner_id is distinct from who then
    raise exception 'That request is no longer open.';
  end if;
  zone := coalesce(nullif(btrim(s.tz), ''), 'UTC');
  if p_accept and r.kind = 'change' then
    if r.proposed_starts_at is null or r.proposed_starts_at <= now() then
      raise exception 'That time has passed.';
    end if;
    update public.planned_sessions
    set starts_at = r.proposed_starts_at,
        client_reminder_sent_at = null
    where id = s.id;
    when_txt := to_char(r.proposed_starts_at at time zone zone, 'Dy DD Mon YYYY, HH24:MI');
    body := left('Your session is now ' || when_txt || '.', 1000);
  elsif p_accept then
    update public.planned_sessions
    set cancelled_at = now(),
        reminder = 'none',
        client_remind = false
    where id = s.id;
    when_txt := to_char(s.starts_at at time zone zone, 'Dy DD Mon YYYY, HH24:MI');
    body := left('Your session on ' || when_txt || ' is cancelled.', 1000);
  else
    body := 'The session stays as planned.';
  end if;
  update public.session_requests
  set status = case when p_accept then 'accepted' else 'declined' end,
      decided_at = now()
  where id = r.id;
  insert into public.messages (sender, recipient, body, session_id)
  values (who, r.client_user_id, body, s.id);
end;
$$;

revoke all on function public.fa_decide_session(uuid, boolean) from public, anon;
grant execute on function public.fa_decide_session(uuid, boolean) to authenticated;

drop function if exists public.fa_my_booked_sessions();

create function public.fa_my_booked_sessions()
returns table (
  id uuid,
  starts_at timestamptz,
  modality text,
  tz text,
  practitioner_name text,
  practitioner_id uuid,
  request_kind text,
  request_status text,
  proposed_starts_at timestamptz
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
         coalesce(nullif(btrim(p.practice_name), ''), nullif(btrim(p.name), ''), 'Your practitioner'),
         s.practitioner_id,
         req.kind,
         req.status,
         req.proposed_starts_at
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
