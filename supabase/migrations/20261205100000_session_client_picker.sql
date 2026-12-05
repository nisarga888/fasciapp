-- Add session: choose an existing client.
-- A signed-in practitioner (or the admin) searches Client Space accounts by
-- name. Every row has id, name and a small photo. Email and phone come back
-- ONLY for clients who booked with this practitioner, have a session with
-- them, or messaged them (mine = true). Anyone else is name and photo only.
-- Limit is capped at 20 and the name filter is plain text, not a pattern.
-- Apply this file in the Supabase SQL editor. Table policies are unchanged.

create or replace function public.fa_pick_clients(p_q text default '', p_limit integer default 20)
returns table (id uuid, name text, photo text, mine boolean, email text, phone text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := (select auth.uid());
  admin_id constant uuid := 'fea03ec6-5408-494d-8848-228c34f357de';
  needle text := lower(left(btrim(coalesce(p_q, '')), 40));
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 20);
begin
  if me is null then
    return;
  end if;
  if me is distinct from admin_id
     and not exists (
       select 1 from public.account_kinds k
       where k.user_id = me and k.kind = 'practitioner'
     )
     and not exists (
       select 1 from public.practitioners p
       where p.user_id = me
         and p.consent is true
         and coalesce(p.admin_hidden, false) = false
     ) then
    return;
  end if;

  return query
  with rel as (
    select b.client_user_id as uid from public.booking_requests b
      where b.practitioner_id = me and b.client_user_id is not null
    union
    select s.client_user_id from public.planned_sessions s
      where s.practitioner_id = me and s.client_user_id is not null
    union
    select m.sender from public.messages m
      where m.recipient = me
  ),
  cand as (
    select
      k.user_id as uid,
      coalesce(public.fa_client_label(k.user_id, ''), '') as nm,
      k.photo as ph,
      k.phone as ph1,
      k.whatsapp as ph2,
      exists (select 1 from rel where rel.uid = k.user_id) as is_mine
    from public.account_kinds k
    where k.kind = 'client'
      and k.user_id is distinct from me
      and not exists (
        select 1 from public.practitioners p
        where p.user_id = k.user_id and coalesce(p.admin_hidden, false)
      )
  )
  select
    c.uid,
    left(c.nm, 80),
    case when char_length(coalesce(c.ph, '')) <= 30000 then public.fa_profile_photo(c.ph) else '' end,
    c.is_mine,
    case when c.is_mine then (select nullif(btrim(u.email), '') from auth.users u where u.id = c.uid) else null end,
    case when c.is_mine then coalesce(nullif(btrim(c.ph1), ''), nullif(btrim(c.ph2), '')) else null end
  from cand c
  where btrim(c.nm) <> ''
    and (needle = '' or position(needle in lower(c.nm)) > 0)
  order by c.is_mine desc, lower(c.nm), c.uid
  limit lim;
end;
$$;

revoke all on function public.fa_pick_clients(text, integer) from public, anon;
grant execute on function public.fa_pick_clients(text, integer) to authenticated;
