-- Body weather check-ins live beside Daily Journal notes in mood_notes.
-- One private row per user per day, mood = 'weather', JSON in body.
-- Existing journal rows (mood = 'journal', plain text) are not rewritten.
-- Row level security is already on mood_notes: auth.uid() = user_id
-- (the table's owner column is user_id). This file only widens the mood
-- check and adds a unique index. Apply it in the Supabase SQL editor.

alter table public.mood_notes drop constraint if exists mood_notes_mood_chk;
alter table public.mood_notes add constraint mood_notes_mood_chk
  check (mood in ('anxious','tired','pain','sleep','tense','overwhelmed','evening','journal','weather'));

create unique index if not exists mood_notes_weather_day_idx
  on public.mood_notes (user_id, day)
  where mood = 'weather' and day is not null;
