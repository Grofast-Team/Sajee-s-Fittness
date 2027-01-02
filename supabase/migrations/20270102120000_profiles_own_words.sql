-- 20270102120000_profiles_own_words.sql
--
-- Setup answers given in the person's own words ("Something else") when none
-- of a question's options fit. Keyed by question id:
--   { "<id>": { "question": "...", "answer": "..." } }
-- Covered by the existing owner-only RLS on profiles.

alter table public.profiles
  add column own_words jsonb not null default '{}'::jsonb;
