# Design: Daily Reminders (sub-phase 4b)

**Date:** 2026-09-19
**Status:** Approved for implementation
**Scope:** User-created, daily-recurring reminders — the data model, the
delivery mechanism, the actions, and the `/reminders` screen. This is the
first of the three deferred sub-phases named in
`docs/superpowers/specs/2026-09-18-modular-categories-design.md`'s Phase 4a
plan (4b: Reminders, 4c: Checklist, 4d: Cycle).

---

## Why this document exists, and what it corrects

The "Daily Reminders" category has existed in the registry
(`src/lib/engines/categories.ts`) since Phase 1, and Phase 4a gave it a
Profile card rendered as `Unavailable`. Investigating what it should
actually become surfaced a real gap: `src/lib/engines/notify.ts`'s
`NotificationKind` is only `'commitment_due' | 'commitment_overdue'` —
this app's entire notification pipeline is a narrow, system-computed
mechanism for bill alerts. There is no schema, engine, or UI anywhere for
a user to author their own reminder. "Daily Reminders" as a category
implies exactly that, independent of whether Money is even enabled, so
this design builds it as a genuinely new, small subsystem rather than a
thin UI over the existing bill pipeline.

## 1. Data model

```sql
create table public.reminder_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  label       text not null check (char_length(label) between 1 and 120),
  remind_at   time not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
```

Deliberately separate from `notifications`. That table is, and stays, the
system-computed *output* — one row per delivered alert. `reminder_rules` is
the user-authored *rule* a delivery is generated from. Conflating them
would make a single table sometimes user-writable and sometimes
system-writable depending on the row, the same ambiguity this codebase
avoids elsewhere with explicit provenance columns (`foods.is_verified`,
`foods.source`).

RLS: standard four-policy own-row shape, matching `session_feedback` /
`fitness_assessments` / `skill_unlocks` / `user_categories`. Added to
`OWNER_TABLES` in `tests/rls/harness.ts`.

## 2. The pure engine — timezone-correct daily scheduling

New module `src/lib/engines/reminders.ts`, following `notify.ts`'s exact
shape: a pure "plan" function, no I/O, no clock read inside it.

### The timezone conversion

The genuinely subtle piece: converting "8pm in `Asia/Kolkata`" (or any
IANA zone — `profiles.timezone` is not hardcoded to India, even though it
defaults there) into the correct UTC instant, using only built-in `Intl`
— no timezone library is a dependency of this project.

```
1. Guess: treat "2026-09-19T20:00:00" as if it were already UTC.
2. Ask Intl.DateTimeFormat what wall-clock time that guessed instant
   actually reads as, formatted in the target timezone.
3. The difference between the guess and that answer is the zone's exact
   UTC offset at that instant. Subtract it from the guess to correct it.
```

This recomputes fresh on every cron run rather than caching an offset, so
it self-corrects across a DST transition without needing to special-case
one — moot for `Asia/Kolkata`'s fixed offset, but not hand-rolled to
assume every user is in a fixed-offset zone.

### The plan function

```ts
export interface ReminderRule {
  id: string;
  label: string;
  remindAt: string; // 'HH:MM'
}

export interface PlannedReminder {
  ruleId: string;
  label: string;
  scheduledAt: string; // ISO UTC instant, today's occurrence
  dedupeKey: string;
}

export function planReminderNotifications(
  rules: ReminderRule[],
  timezone: string,
  now: Date,
): PlannedReminder[]
```

Every rule produces one planned reminder, `scheduledAt` set to *today's*
occurrence of its `remind_at` via the conversion above, and
`dedupeKey = reminder:${rule.id}:${todayDateInZone}` — computed from the
date *in the user's zone*, not the server's, so a rule fires at most once
per the user's own calendar day even if the cron runs more than once.

### One small, existing-code touch

`notify.ts`'s shared `PlannedNotification` interface gains an optional
`scheduledAt?: string`, defaulting to "now" when absent. Commitment
notifications are unaffected — they never set it, so they keep firing
immediately, exactly as today. Reminders are the first (and so far only)
source that sets it explicitly, to a future instant.
`src/lib/data/notifications.ts`'s `getInbox()` needs **no change at all**
— its existing `.lte('scheduled_at', new Date().toISOString())` filter
already does precisely the "don't show it before its time" job this
feature needs.

### One honest limitation, not built around

The daily cron (see §3) runs once, at 07:00 IST. A reminder created mid-
afternoon does not fire until *tomorrow's* run, even if its own time is
later that same day. Adding an immediate on-create check would be real
extra complexity for a narrow edge case that resolves itself within 24
hours; this is stated as a known limitation, not solved in this version.

## 3. Cron integration

A second, self-contained block appended to
`src/app/api/cron/daily/route.ts`, **after** the existing commitment
loop — not interleaved with it, so that already-working, tested path is
untouched rather than restructured:

```
query all reminder_rules where active = true
group by user_id
for each user:
  fetch profiles.timezone (same per-user-query style the existing
    commitment loop already uses for money_settings)
  planned = planReminderNotifications(rules, timezone, today)
  upsert into notifications, the same onConflict('user_id,dedupe_key')
    + ignoreDuplicates pattern already used for commitments
```

A separate block, not a merge into the existing loop: the existing query
only iterates users who *have* commitments, so a user with reminders but
no commitments would otherwise never be scanned at all.

## 4. Actions and guard placement

Mirroring `toggleCategory`'s exact precedent one level down — gate only
the direction that extends state, never the direction that reduces it:

- `createReminder(label, remindAt)` — gated
  (`requireCategoryEnabled(supabase, userId, 'reminders')`); creates new
  active state.
- `setReminderActive(id, active)` — gated **only when `active === true`**,
  the identical shape to `toggleCategory`'s Fitness-enable refusal.
  Pausing (`false`) is always allowed, uniformly.
- `deleteReminder(id)` — ungated, matching the `deleteFoodLog` precedent:
  removing something that already exists is maintenance, not category
  extension.

**Deliberately not built:** an `updateReminder` action for editing an
existing rule's label or time. Delete-and-recreate is a reasonable
interaction for a first version; an edit flow is UI complexity this MVP
does not need yet.

## 5. The `/reminders` page and the Profile update

`(app)/reminders/page.tsx` — a list of the user's rules (label, time,
active/paused), each with pause/resume and delete controls, plus a simple
add form (label + time) at the top. Reuses `Panel`/`Section` and a
`ProfileToggle`-style switch for pause/resume — no new UI patterns.

`(app)/profile/page.tsx`'s existing `hasPage = c.key === 'money'` check
becomes `hasPage = c.key === 'money' || c.key === 'reminders'` — Reminders
gets a real `ProfileToggle` instead of `Unavailable`, using the exact
mechanism Phase 4a already built for this.

---

## Testing

- `planReminderNotifications` and the timezone-conversion helper: unit
  tests, no I/O — the same discipline as `src/lib/engines`. Cases to
  cover explicitly: a reminder whose local time has already passed today
  (should still schedule for today, not skip to tomorrow — the cron
  always pre-schedules the day's occurrence regardless of whether it's
  already past when the cron runs, since `getInbox()`'s own filter is
  what withholds it if genuinely in the future, and if the local time is
  already behind "now" when the cron runs, the row shows immediately on
  next inbox read); a non-IST timezone, to confirm the conversion is not
  hardcoded to a fixed offset; the dedupe key computed from the user's
  own calendar date, not the server's.
- `createReminder`/`setReminderActive`/`deleteReminder`: verified live
  against the project, matching this codebase's established convention
  for I/O-heavy server actions.
- RLS: `reminder_rules` added to `tests/rls/isolation.test.ts`'s sweep.

## Order of work

1. Migration (`reminder_rules` + RLS) + the pure engine module + its unit
   tests — all verifiable before any UI or cron change exists.
2. The three actions.
3. `/reminders` page + the Profile `hasPage` update.
4. The cron integration, applied and verified last, once everything it
   depends on (the actions creating real rules to schedule) already
   exists.
