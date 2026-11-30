-- Two account kinds only: client and practitioner.
-- Anyone who is not already a practitioner becomes a client.
-- Newsletter fields are not changed. No mailing list is touched.

update public.account_kinds
set kind = 'client', updated_at = now()
where kind is null or kind not in ('client', 'practitioner');

update auth.users u
set raw_user_meta_data = jsonb_set(coalesce(u.raw_user_meta_data, '{}'::jsonb), '{account_type}', '"client"', true)
where coalesce(u.raw_user_meta_data->>'account_type', '') not in ('client', 'practitioner')
  and not exists (
    select 1 from public.practitioners p
    where p.user_id = u.id
      and (
        nullif(btrim(coalesce(p.name, '')), '') is not null
        or nullif(btrim(coalesce(p.city, '')), '') is not null
        or nullif(btrim(coalesce(p.address, '')), '') is not null
      )
  )
  and not exists (
    select 1 from public.account_kinds k
    where k.user_id = u.id and k.kind = 'practitioner'
  );

insert into public.account_kinds (user_id, kind)
select u.id, 'client'
from auth.users u
where coalesce(u.raw_user_meta_data->>'account_type', '') = 'client'
  and not exists (
    select 1 from public.practitioners p
    where p.user_id = u.id
      and (
        nullif(btrim(coalesce(p.name, '')), '') is not null
        or nullif(btrim(coalesce(p.city, '')), '') is not null
        or nullif(btrim(coalesce(p.address, '')), '') is not null
      )
  )
  and not exists (
    select 1 from public.account_kinds k
    where k.user_id = u.id and k.kind = 'practitioner'
  )
on conflict (user_id) do update
set kind = 'client', updated_at = now()
where public.account_kinds.kind is distinct from 'practitioner'
  and public.account_kinds.kind is distinct from 'client';
