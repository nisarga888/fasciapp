-- Gratitude journal: one private row per user per day.
-- Owner-only. Does not change mood_notes, prices, or Stripe.
-- Apply this file in the Supabase SQL editor. The app still opens if it is not applied yet.

create table if not exists public.gratitude_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  line1 text not null default '',
  line2 text not null default '',
  line3 text not null default '',
  thoughts text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, day),
  constraint gratitude_line1_chk check (char_length(line1) <= 160),
  constraint gratitude_line2_chk check (char_length(line2) <= 160),
  constraint gratitude_line3_chk check (char_length(line3) <= 160),
  constraint gratitude_thoughts_chk check (char_length(thoughts) <= 2000)
);

alter table public.gratitude_entries enable row level security;

drop policy if exists gratitude_entries_owner on public.gratitude_entries;
create policy gratitude_entries_owner on public.gratitude_entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.gratitude_entries from public, anon, authenticated;
grant select, insert, update, delete on table public.gratitude_entries to authenticated;
