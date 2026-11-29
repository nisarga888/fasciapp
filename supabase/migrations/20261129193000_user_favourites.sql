-- My Favourites. One private list per signed-in person (clients and practitioners).
-- There is no earlier favourites table. Hearts on practitioner profiles stay in
-- localStorage on the phone and are a different list.
-- Apply this in the Supabase SQL editor. Until it is applied, the app keeps the
-- list in localStorage for that account.

create table if not exists public.user_favourites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  ref text not null,
  title text not null,
  source text not null default 'FasciApp Lab',
  url text not null default '',
  created_at timestamptz not null default now(),
  constraint user_favourites_kind_chk check (kind in ('lab', 'section', 'mood', 'journey', 'gift', 'toolkit', 'web', 'quote', 'journal')),
  constraint user_favourites_ref_chk check (char_length(btrim(ref)) between 1 and 200),
  constraint user_favourites_title_chk check (char_length(btrim(title)) between 1 and 160),
  constraint user_favourites_source_chk check (char_length(source) between 1 and 120),
  constraint user_favourites_url_chk check (url = '' or (url ~* '^https?://[^[:space:]]+$' and char_length(url) <= 500)),
  constraint user_favourites_unique unique (user_id, kind, ref)
);

create index if not exists user_favourites_owner_idx
  on public.user_favourites (user_id, created_at desc);

alter table public.user_favourites enable row level security;

drop policy if exists user_favourites_select on public.user_favourites;
create policy user_favourites_select on public.user_favourites
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists user_favourites_insert on public.user_favourites;
create policy user_favourites_insert on public.user_favourites
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists user_favourites_update on public.user_favourites;
create policy user_favourites_update on public.user_favourites
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists user_favourites_delete on public.user_favourites;
create policy user_favourites_delete on public.user_favourites
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_favourites from public, anon, authenticated;
grant select, insert, update, delete on table public.user_favourites to authenticated;
