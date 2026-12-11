-- Private practitioner-only client overview and per-session comments (v0.23.364).
-- Same key as client_notes: the normalized client name (client_key).
-- Rows are readable and writable by their owner only. Clients never see them.

create table if not exists public.client_overviews (
  practitioner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_key text not null,
  client_name text,
  main_issue text not null default '',
  intention text not null default '',
  overview text not null default '',
  updated_at timestamptz not null default now(),
  primary key (practitioner_id, client_key),
  constraint client_overviews_key_len check (char_length(client_key) between 1 and 160),
  constraint client_overviews_issue_len check (char_length(main_issue) <= 300),
  constraint client_overviews_intention_len check (char_length(intention) <= 500),
  constraint client_overviews_overview_len check (char_length(overview) <= 4000)
);

-- session_ref: p:<planned_sessions.id> (calendar), s:<sessions.id> (logged), b:<booking_requests.id> (request)
create table if not exists public.session_comments (
  practitioner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_ref text not null,
  client_key text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (practitioner_id, session_ref),
  constraint session_comments_ref_fmt check (session_ref ~ '^[psb]:[0-9a-fA-F-]{36}$'),
  constraint session_comments_key_len check (char_length(client_key) between 1 and 160),
  constraint session_comments_body_len check (char_length(body) between 1 and 4000)
);
create index if not exists session_comments_client_idx on public.session_comments (practitioner_id, client_key);

alter table public.client_overviews enable row level security;
alter table public.session_comments enable row level security;

drop policy if exists client_overviews_owner on public.client_overviews;
create policy client_overviews_owner on public.client_overviews
  for all to authenticated
  using (practitioner_id = (select auth.uid()))
  with check (practitioner_id = (select auth.uid()));

drop policy if exists session_comments_owner on public.session_comments;
create policy session_comments_owner on public.session_comments
  for all to authenticated
  using (practitioner_id = (select auth.uid()))
  with check (practitioner_id = (select auth.uid()));

revoke all on public.client_overviews, public.session_comments from public, anon;
grant select, insert, update, delete on public.client_overviews, public.session_comments to authenticated;
