-- Device push subscriptions for Inbox alerts. Each person can read and
-- write only their own rows. The message-push function uses the service role.
-- Apply this file in the Supabase SQL editor. The app still runs without it:
-- open Inbox alerts stay in the app, and Web Push waits until this table exists.

create table if not exists public.push_subscriptions (
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint),
  constraint push_endpoint_chk check (char_length(endpoint) between 12 and 500 and endpoint like 'https://%'),
  constraint push_key_chk check (char_length(p256dh) between 8 and 200 and char_length(auth) between 8 and 80)
);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_owner on public.push_subscriptions;
create policy push_subscriptions_owner on public.push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;
