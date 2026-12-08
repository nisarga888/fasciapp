-- Share in FasciApp: a member picker for the share sheet.
-- A share is a normal inbox message (title, link, optional note), so it
-- reuses the messages table, its read-own policy, the rate limits, the unread
-- badge and the existing push hook. This file only adds the member search.
--
-- fa_search_members(q, limit) is for any signed-in account.
--  * Returns id, display name, small photo and role only. Never email or phone.
--  * Needs 2 or more characters to search. With fewer it returns the people
--    this account has already messaged (up to 8), so a short list is one tap.
--  * Capped at 20 rows. The text is matched as plain text, not a pattern.
--  * Leaves out the caller, practitioners who switched their listing off
--    (consent false) or were hidden by the admin, and accounts with no name.
--  * A photo is returned only when it is small. The app uses the directory
--    photo or initials otherwise.
-- Apply this file in the Supabase SQL editor. Table policies are unchanged.

create or replace function public.fa_search_members(p_q text default '', p_limit integer default 20)
returns table (id uuid, name text, photo text, role text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := (select auth.uid());
  raw text := lower(left(btrim(coalesce(p_q, '')), 40));
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 20);
  fold_from constant text := 'ąćęłńóśźżäöüßéèêëáàâãåíìîïñôõçšžčřěůúýđ';
  fold_to   constant text := 'acelnoszzaouseeeeaaaaaiiiinoocszcreuuyd';
  needle text;
  searching boolean;
begin
  if me is null then
    return;
  end if;
  needle := translate(raw, fold_from, fold_to);
  searching := char_length(needle) >= 2;
  if char_length(needle) = 1 then
    -- one character is too little to search; show recent people instead
    needle := '';
  end if;

  return query
  with pr as (
    select
      p.user_id as uid,
      nullif(btrim(coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.practice_name), ''))), '') as nm,
      p.photo as ph
    from public.practitioners p
    where p.user_id is not null
      and p.user_id <> me
      and p.consent is not false
      and not coalesce(p.admin_hidden, false)
  ),
  blocked as (
    select p.user_id as uid from public.practitioners p
    where p.user_id is not null and (p.consent is false or coalesce(p.admin_hidden, false))
  ),
  cl as (
    select
      k.user_id as uid,
      nullif(btrim(coalesce(
        case when lower(btrim(coalesce(k.display_name, ''))) in ('', 'client', 'fasciapp member') then null else btrim(k.display_name) end,
        nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
        nullif(btrim(u.raw_user_meta_data->>'name'), ''),
        (
          select nullif(btrim(r.guest_name), '')
          from public.booking_requests r
          where r.client_user_id = k.user_id
            and lower(btrim(coalesce(r.guest_name, ''))) not in ('', 'client', 'fasciapp member')
          order by r.created_at desc
          limit 1
        )
      )), '') as nm,
      k.photo as ph,
      k.kind as kd
    from public.account_kinds k
    join auth.users u on u.id = k.user_id
    where k.kind in ('client', 'practitioner')
      and k.user_id <> me
      and not exists (select 1 from blocked b where b.uid = k.user_id)
      and not exists (select 1 from pr where pr.uid = k.user_id)
  ),
  pool as (
    select pr.uid, pr.nm, pr.ph, 'practitioner'::text as rl from pr
    union all
    select cl.uid, cl.nm, cl.ph, case when cl.kd = 'practitioner' then 'practitioner' else 'member' end from cl
  ),
  recent as (
    select o.uid, max(o.ts) as ts
    from (
      select m.recipient as uid, m.created_at as ts from public.messages m where m.sender = me
      union all
      select m.sender, m.created_at from public.messages m where m.recipient = me
    ) o
    group by o.uid
  ),
  shown as (
    select
      pool.uid, pool.nm, pool.ph, pool.rl,
      translate(lower(pool.nm), fold_from, fold_to) as folded,
      recent.ts as recent_at
    from pool
    left join recent on recent.uid = pool.uid
    where pool.nm is not null
  )
  select
    s.uid,
    left(s.nm, 80),
    case when char_length(coalesce(s.ph, '')) <= 30000 then public.fa_profile_photo(s.ph) else '' end,
    s.rl
  from shown s
  where case
          when searching then position(needle in s.folded) > 0
          else s.recent_at is not null
        end
  order by
    case when searching and left(s.folded, char_length(needle)) = needle then 0 else 1 end,
    s.recent_at desc nulls last,
    s.folded,
    s.uid
  limit case when searching then lim else least(lim, 8) end;
end;
$$;

revoke all on function public.fa_search_members(text, integer) from public, anon;
grant execute on function public.fa_search_members(text, integer) to authenticated;

comment on function public.fa_search_members(text, integer) is
  'Share in FasciApp member picker. id, name, small photo and role only. 2+ characters, max 20 rows, signed-in only.';
