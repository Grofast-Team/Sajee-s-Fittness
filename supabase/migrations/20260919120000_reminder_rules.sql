-- 20260919120000_reminder_rules.sql
--
-- User-authored daily reminders (design spec
-- docs/superpowers/specs/2026-09-19-daily-reminders-design.md, section 1).
--
-- Deliberately separate from notifications: that table is the
-- system-computed *output*, one row per delivered alert. This table is the
-- user-authored *rule* a delivery is generated from. The daily cron
-- (src/app/api/cron/daily/route.ts) reads active rows here and writes rows
-- there - nothing here is ever read as a notification directly.

create table public.reminder_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  label       text not null check (char_length(label) between 1 and 120),
  remind_at   time not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index reminder_rules_user_idx on public.reminder_rules (user_id);
create index reminder_rules_active_idx on public.reminder_rules (user_id) where active;

create trigger reminder_rules_touch before update on public.reminder_rules
  for each row execute function private.touch_updated_at();

comment on table public.reminder_rules is
  'User-authored daily reminder rules. The daily cron reads the active ones '
  'and writes deliveries to notifications - see the design spec in '
  'docs/superpowers/specs/2026-09-19-daily-reminders-design.md.';

-- ---------------------------------------------------------------------------
-- Row Level Security. Same four-policy shape as user_categories in
-- 20260903120021_user_categories.sql.
-- ---------------------------------------------------------------------------
alter table public.reminder_rules enable row level security;

create policy reminder_rules_select_own on public.reminder_rules
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy reminder_rules_insert_own on public.reminder_rules
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy reminder_rules_update_own on public.reminder_rules
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy reminder_rules_delete_own on public.reminder_rules
  for delete to authenticated
  using ((select auth.uid()) = user_id);
