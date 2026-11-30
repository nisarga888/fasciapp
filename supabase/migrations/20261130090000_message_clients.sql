-- Names and photos of Client Space accounts, for messaging only.
-- A signed-in practitioner or the admin can read them. Another client cannot.
-- Returns id, name, photo and kind. No email. Table policies stay as they are.
-- Apply this file in the Supabase SQL editor. The app keeps the public
-- practitioner list if this function is not there yet.

create or replace function public.fa_message_clients()
returns table (id uuid, name text, photo text, kind text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  admin_id constant uuid := 'fea03ec6-5408-494d-8848-228c34f357de';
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
  select
    k.user_id,
    left(coalesce(
      nullif(btrim(k.display_name), ''),
      nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data->>'name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), '')
    ), 80),
    public.fa_profile_photo(k.photo),
    'client'::text
  from public.account_kinds k
  join auth.users u on u.id = k.user_id
  where k.kind = 'client'
    and k.user_id is distinct from me
    and not exists (
      select 1 from public.practitioners p
      where p.user_id = k.user_id
        and coalesce(p.admin_hidden, false)
    );
end;
$$;

revoke all on function public.fa_message_clients() from public, anon;
grant execute on function public.fa_message_clients() to authenticated;
