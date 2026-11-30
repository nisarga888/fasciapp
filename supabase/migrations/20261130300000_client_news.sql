-- Client accounts can keep a phone, a WhatsApp number, and the news choice.
-- The columns stay on the owner's own row. Existing policies are unchanged.
-- Apply this file in the Supabase SQL editor.

alter table public.account_kinds
  add column if not exists phone text,
  add column if not exists whatsapp text,
  add column if not exists newsletter_opt_in boolean not null default false,
  add column if not exists newsletter_opt_in_at timestamptz;

alter table public.account_kinds drop constraint if exists account_kinds_phone_chk;
alter table public.account_kinds
  add constraint account_kinds_phone_chk check (phone is null or char_length(phone) <= 40);

alter table public.account_kinds drop constraint if exists account_kinds_whatsapp_chk;
alter table public.account_kinds
  add constraint account_kinds_whatsapp_chk check (whatsapp is null or char_length(whatsapp) <= 40);

comment on column public.account_kinds.newsletter_opt_in is
  'True when the client asked for FasciApp news at sign-up.';
comment on column public.account_kinds.newsletter_opt_in_at is
  'When the client opted in. Null when they did not.';
