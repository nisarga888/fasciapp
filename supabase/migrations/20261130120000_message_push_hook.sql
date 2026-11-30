-- Inbox Web Push without Dashboard secrets.
-- Subscriptions stay private to each account. The VAPID keys and the hook
-- secret live in private.push_config, which the API does not expose.
-- Only the service role can read them, through fa_push_config().
-- Apply this file, then run the insert at the bottom of the agent report.
-- A message still saves if the push call fails.

create extension if not exists pg_net with schema extensions;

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

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.push_config (
  id integer primary key default 1,
  vapid_public text not null,
  vapid_private text not null,
  vapid_subject text not null,
  hook_secret text not null,
  constraint push_config_one check (id = 1)
);

revoke all on table private.push_config from public, anon, authenticated;

create or replace function public.fa_push_config()
returns table (vapid_public text, vapid_private text, vapid_subject text, hook_secret text)
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    return;
  end if;
  return query
  select c.vapid_public, c.vapid_private, c.vapid_subject, c.hook_secret
  from private.push_config c
  where c.id = 1;
end;
$$;

revoke all on function public.fa_push_config() from public, anon, authenticated;
grant execute on function public.fa_push_config() to service_role;

create or replace function public.fa_message_push_hook()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  secret text;
begin
  if new.sender is not distinct from new.recipient then
    return new;
  end if;
  select c.hook_secret into secret from private.push_config c where c.id = 1;
  if secret is null or secret = '' then
    return new;
  end if;
  perform net.http_post(
    url := 'https://smgccthvratixddwfhmu.supabase.co/functions/v1/message-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
    body := jsonb_build_object(
      'id', new.id,
      'sender', new.sender,
      'recipient', new.recipient,
      'body', left(coalesce(new.body, ''), 180)
    )
  );
  return new;
exception when others then
  return new;
end;
$$;

revoke all on function public.fa_message_push_hook() from public, anon, authenticated;

drop trigger if exists messages_push on public.messages;
create trigger messages_push
  after insert on public.messages
  for each row execute function public.fa_message_push_hook();
