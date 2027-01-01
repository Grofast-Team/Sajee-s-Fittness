-- 20261231120000_cycle_days.sql
--
-- The period tracker (Cycle category, sub-phase 4d). Design spec:
-- docs/superpowers/specs/2026-12-31-cycle-tracker-design.md, section 1.
--
-- One row per logged day. Periods, cycle lengths and the next-period range
-- are derived from these rows by src/lib/engines/cycle.ts, never stored, so
-- editing a single day can never leave two tables disagreeing about when a
-- period ended.
--
-- flow null means no bleeding that day (a symptoms-only day). A day with no
-- flow and no symptoms is deleted by the app rather than stored empty.
--
-- No fertile-window or ovulation data is stored or derived anywhere.

create table public.cycle_days (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  flow        text check (flow in ('spotting','light','medium','heavy')),
  symptoms    text[] not null default array[]::text[]
              check (symptoms <@ array['cramps','bloating','headache',
                     'low_energy','mood','acne']::text[]),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, day)
);

create index cycle_days_user_day_idx on public.cycle_days (user_id, day desc);

create trigger cycle_days_touch before update on public.cycle_days
  for each row execute function private.touch_updated_at();

comment on table public.cycle_days is
  'Opt-in period tracking, one row per logged day. Never sent to the AI coach, '
  'never used to predict fertility - see '
  'docs/superpowers/specs/2026-12-31-cycle-tracker-design.md.';

-- ---------------------------------------------------------------------------
-- Row Level Security. Same four-policy shape as reminder_rules in
-- 20260919120000_reminder_rules.sql.
-- ---------------------------------------------------------------------------
alter table public.cycle_days enable row level security;

create policy cycle_days_select_own on public.cycle_days
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy cycle_days_insert_own on public.cycle_days
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy cycle_days_update_own on public.cycle_days
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy cycle_days_delete_own on public.cycle_days
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- cycle_logs (one row per period, from 20260829100003_tracking.sql) is
-- replaced by cycle_days. Nothing in src/ ever read or wrote it.
-- ---------------------------------------------------------------------------
-- Spec section 1: if cycle_logs holds any rows, stop rather than destroy
-- them. Convert them to cycle_days (each start..end as 'medium') first.
do $$
begin
  if to_regclass('public.cycle_logs') is not null then
    if exists (select 1 from public.cycle_logs) then
      raise exception 'cycle_logs has rows: convert them to cycle_days before dropping (see docs/superpowers/specs/2026-12-31-cycle-tracker-design.md section 1)';
    end if;
  end if;
end $$;

drop table if exists public.cycle_logs;
