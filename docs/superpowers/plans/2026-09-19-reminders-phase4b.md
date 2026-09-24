# Daily Reminders (Phase 4b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user create their own daily-recurring reminders (a label and a time of day) and see them delivered through the existing notification inbox, gated behind the "reminders" category exactly like every other no-setup category.

**Architecture:** A new `reminder_rules` table holds user-authored rules. A pure engine (`src/lib/engines/reminders.ts`) converts a rule's local time-of-day into today's UTC instant, using only built-in `Intl` (no timezone library). A new block in the existing daily cron reads active rules, plans today's occurrence for each, and upserts them into the existing `notifications` table — the same table and the same inbox display path Money's bill alerts already use, so no display-side code changes. Three server actions (create/pause-resume/delete) follow this codebase's `requireCategoryEnabled` guard convention, and a small UI (`/reminders` page + Profile toggle) reuses existing components.

**Tech Stack:** Next.js App Router (Server Components + Server Actions), Supabase (Postgres + RLS), Vitest, `Intl.DateTimeFormat` for timezone math.

**Spec:** `docs/superpowers/specs/2026-09-19-daily-reminders-design.md` (and its parent, `docs/superpowers/specs/2026-09-18-modular-categories-design.md`, for the category-gating conventions this reuses).

## Global Constraints

- `reminder_rules` is separate from `notifications` — it is the user-authored *rule*, never the delivered *output*. (Spec §1)
- RLS on `reminder_rules` uses the same four-policy own-row shape as `user_categories` / `session_feedback` / `fitness_assessments` / `skill_unlocks`. (Spec §1)
- The timezone conversion recomputes fresh on every call — no cached offset — so it self-corrects across a DST transition. (Spec §2)
- `notify.ts`'s `PlannedNotification.scheduledAt` is optional and defaults to "now" when absent; existing commitment notifications never set it and are unaffected. (Spec §2)
- `src/lib/data/notifications.ts`'s `getInbox()` needs **no code change** — its existing `.lte('scheduled_at', new Date().toISOString())` filter already withholds a not-yet-due reminder. (Spec §2)
- The cron integration is a **second, self-contained block**, appended after the existing commitment loop in `src/app/api/cron/daily/route.ts` — never interleaved with it. (Spec §3)
- Guard placement: `createReminder` is gated; `setReminderActive` is gated **only when `active === true`** (pausing is always allowed); `deleteReminder` is ungated. (Spec §4)
- No `updateReminder` action — delete-and-recreate is the only edit path in this version. (Spec §4)
- Order of work: (1) migration + RLS, (2) pure engine + unit tests, (3) data layer + actions, (4) UI, (5) cron integration last. (Spec, "Order of work")

---

### Task 1: `reminder_rules` table and RLS

**Files:**
- Create: `supabase/migrations/20260919120000_reminder_rules.sql`
- Modify: `tests/rls/harness.ts` (add `'reminder_rules'` to `OWNER_TABLES`)

**Interfaces:**
- Produces: table `public.reminder_rules` with columns `id uuid`, `user_id uuid`, `label text`, `remind_at time`, `active boolean`, `created_at timestamptz`, `updated_at timestamptz`. Later tasks read/write this table by these exact column names.

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/20260919120000_reminder_rules.sql`:

```sql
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
```

- [ ] **Step 2: Apply the migration to the live project**

Use the Supabase MCP tool (`mcp__plugin_supabase_supabase__apply_migration`) or the Supabase CLI, whichever this environment has configured — check for existing usage in the last few migrations' commit history if unsure. Confirm success by listing tables and seeing `reminder_rules` appear.

- [ ] **Step 3: Add `reminder_rules` to the RLS isolation sweep**

In `tests/rls/harness.ts`, find the `OWNER_TABLES` array (currently ends with `'money_settings',`). Add `'reminder_rules',` as a new entry anywhere in the array — order does not matter, the suite just walks the whole list.

- [ ] **Step 4: Run the RLS suite**

Run: `npm run test:rls`
Expected: PASS, including the new `reminder_rules` row in the "anonymous access reaches no user-owned table" sweep and the isolation-between-users sweep (both loop over `OWNER_TABLES` generically — no per-table test code to add).

If this environment has no live Supabase project configured (`rlsConfigured` is false), this suite is skipped entirely (`describe.skip`) rather than failing — note that in your report rather than treating a skip as a pass you verified.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260919120000_reminder_rules.sql tests/rls/harness.ts
git commit -m "$(cat <<'EOF'
Add reminder_rules table for Phase 4b

Same four-policy RLS shape as user_categories. Separate from
notifications, which stays the system-computed delivery output.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: The pure engine and its unit tests

**Files:**
- Create: `src/lib/engines/reminders.ts`
- Create: `tests/reminders.test.ts`
- Modify: `src/lib/engines/notify.ts:23-30`

**Interfaces:**
- Consumes: nothing from other tasks (pure, standalone).
- Produces (read by Task 5): `ReminderRule { id: string; label: string; remindAt: string }`, `PlannedReminder { ruleId: string; label: string; scheduledAt: string; dedupeKey: string }`, `planReminderNotifications(rules: ReminderRule[], timezone: string, now: Date): PlannedReminder[]`, all exported from `src/lib/engines/reminders.ts`.
- Produces (no other task reads this directly, but it must compile): `PlannedNotification` in `src/lib/engines/notify.ts` gains an optional `scheduledAt?: string` field.

- [ ] **Step 1: Write the failing tests**

Create `tests/reminders.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { planReminderNotifications, type ReminderRule } from '@/lib/engines/reminders';

const rule = (over: Partial<ReminderRule> = {}): ReminderRule => ({
  id: 'rule-1',
  label: 'Take the evening tablets',
  remindAt: '08:00',
  ...over,
});

describe('planReminderNotifications', () => {
  it('converts a local time to the correct UTC instant, for a zone that is not IST', () => {
    // Noon UTC keeps the local date unambiguous in every zone this test
    // could reasonably hit. EST in January is a fixed UTC-05:00 offset -
    // no DST to account for.
    const now = new Date('2026-01-15T12:00:00.000Z');
    const [planned] = planReminderNotifications(
      [rule({ remindAt: '09:00' })],
      'America/New_York',
      now,
    );
    expect(planned.scheduledAt).toBe('2026-01-15T14:00:00.000Z');
  });

  it('still schedules today even when that local time has already passed', () => {
    // 01:30 UTC = 07:00 in Asia/Kolkata (+05:30) - roughly this app's own
    // cron run time. A rule for 06:00 local has already fired by then, but
    // it must still be scheduled for today, not skipped to tomorrow -
    // getInbox's own scheduled_at filter is what decides visibility, not
    // this function.
    const now = new Date('2026-09-19T01:30:00.000Z');
    const [planned] = planReminderNotifications(
      [rule({ remindAt: '06:00' })],
      'Asia/Kolkata',
      now,
    );
    expect(planned.scheduledAt).toBe('2026-09-19T00:30:00.000Z');
    expect(new Date(planned.scheduledAt).getTime()).toBeLessThan(now.getTime());
  });

  it('keys dedupe on the date in the user\'s own zone, not the server\'s', () => {
    // This instant is 19 September in UTC but already 20 September in
    // Asia/Kolkata (+05:30 pushes 20:00 UTC to 01:30 the next day there).
    const now = new Date('2026-09-19T20:00:00.000Z');
    const [planned] = planReminderNotifications(
      [rule({ id: 'rule-9' })],
      'Asia/Kolkata',
      now,
    );
    expect(planned.dedupeKey).toBe('reminder:rule-9:2026-09-20');
  });

  it('produces one planned reminder per rule, in order, carrying each label', () => {
    const now = new Date('2026-01-15T12:00:00.000Z');
    const planned = planReminderNotifications(
      [rule({ id: 'a' }), rule({ id: 'b', label: 'Stretch' })],
      'Asia/Kolkata',
      now,
    );
    expect(planned.map((p) => p.ruleId)).toEqual(['a', 'b']);
    expect(planned[1].label).toBe('Stretch');
  });

  it('returns nothing for an empty rule list', () => {
    expect(planReminderNotifications([], 'Asia/Kolkata', new Date())).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/reminders.test.ts`
Expected: FAIL — `Cannot find module '@/lib/engines/reminders'` (the module does not exist yet).

- [ ] **Step 3: Write the engine**

Create `src/lib/engines/reminders.ts`:

```ts
/**
 * Turning "6pm in Asia/Kolkata" into the UTC instant a cron job can compare
 * against, and deciding what to raise today about a user's own reminder
 * rules.
 *
 * Pure: no clock read, no I/O, no framework import - the same discipline as
 * the rest of src/lib/engines. `now` is a parameter, not `new Date()`, so
 * the timezone conversion below is exercised by ordinary unit tests rather
 * than real-clock timing.
 */

export interface ReminderRule {
  id: string;
  label: string;
  /** 'HH:MM', 24-hour, in the user's own timezone. */
  remindAt: string;
}

export interface PlannedReminder {
  ruleId: string;
  label: string;
  /** ISO UTC instant: today's occurrence of this rule, in the user's zone. */
  scheduledAt: string;
  /** Identity of the day this fires for, so a second cron run the same day
   *  never raises it twice. */
  dedupeKey: string;
}

/**
 * The date, as read on a calendar in `timezone`, for the instant `now`.
 *
 * This is what makes dedup correct: a reminder fires at most once per the
 * user's own day, not the server's. Someone in Asia/Kolkata just after
 * midnight UTC is already on tomorrow's date locally, and the dedupe key
 * has to reflect that or a reminder near the UTC day boundary could
 * double-fire.
 */
function todayDateInZone(now: Date, timezone: string): string {
  try {
    // en-CA formats as YYYY-MM-DD directly - no field reordering needed.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    // An unrecognised zone degrades to the server's own date rather than
    // throwing and losing every reminder for that user.
    return now.toISOString().slice(0, 10);
  }
}

/**
 * The UTC instant that reads as `HH:MM` on `dateStr`, in `timezone`.
 *
 * `Intl` can format an instant into a timezone but not the reverse, so this
 * guesses (treats the wall-clock string as if it were already UTC), asks
 * `Intl` what that guess actually reads as in the target zone, and corrects
 * by the difference. It recomputes on every call rather than caching an
 * offset, so a DST transition self-corrects without a special case.
 */
function zonedInstant(dateStr: string, timeStr: string, timezone: string): Date {
  const guess = new Date(`${dateStr}T${timeStr}:00.000Z`);

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(guess);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const readAsUtc = new Date(
      `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}.000Z`,
    );

    const offsetMs = readAsUtc.getTime() - guess.getTime();
    return new Date(guess.getTime() - offsetMs);
  } catch {
    // An unrecognised zone degrades to treating the time as already UTC,
    // rather than throwing and losing the reminder outright.
    return guess;
  }
}

/**
 * What to raise today about a user's own reminder rules.
 *
 * Every rule produces exactly one planned reminder, scheduled for *today's*
 * occurrence of its time - even if that time has already passed today by
 * the time this runs. The cron runs once a day, so pre-computing today's
 * occurrence and letting the existing inbox filter (`scheduled_at <= now`)
 * decide what is visible is simpler than trying to catch every rule at the
 * exact instant it fires.
 */
export function planReminderNotifications(
  rules: ReminderRule[],
  timezone: string,
  now: Date,
): PlannedReminder[] {
  const dateStr = todayDateInZone(now, timezone);

  return rules.map((rule) => ({
    ruleId: rule.id,
    label: rule.label,
    scheduledAt: zonedInstant(dateStr, rule.remindAt, timezone).toISOString(),
    dedupeKey: `reminder:${rule.id}:${dateStr}`,
  }));
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/reminders.test.ts`
Expected: PASS, all 5 tests.

- [ ] **Step 5: Add `scheduledAt` to `PlannedNotification`**

In `src/lib/engines/notify.ts`, the `PlannedNotification` interface currently reads (lines 23-30):

```ts
export interface PlannedNotification {
  kind: NotificationKind;
  title: string;
  body: string;
  deepLink: string;
  /** Identity of the *event*, so the same one is never raised twice. */
  dedupeKey: string;
}
```

Change it to:

```ts
export interface PlannedNotification {
  kind: NotificationKind;
  title: string;
  body: string;
  deepLink: string;
  /** Identity of the *event*, so the same one is never raised twice. */
  dedupeKey: string;
  /** When this should first become visible. Omitted means now - only
   *  reminders (src/lib/engines/reminders.ts, via the daily cron) set this
   *  explicitly; commitment notifications never do and are unaffected. */
  scheduledAt?: string;
}
```

This is the only change to this file. `planCommitmentNotifications` returns object literals that don't set `scheduledAt`, which remains valid since the field is optional.

- [ ] **Step 6: Run the full test suite to confirm nothing broke**

Run: `npm test`
Expected: PASS. `tests/notify.test.ts` is unaffected — it doesn't construct `PlannedNotification` objects with an exhaustive-keys check, and the new field is optional.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engines/reminders.ts tests/reminders.test.ts src/lib/engines/notify.ts
git commit -m "$(cat <<'EOF'
Add the pure reminders engine and PlannedNotification.scheduledAt

planReminderNotifications converts a rule's local time-of-day into
today's UTC instant using Intl's guess-and-correct technique, no
timezone library. scheduledAt is optional on PlannedNotification and
unused by existing commitment notifications.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Data layer and server actions

**Files:**
- Create: `src/lib/data/reminders.ts`
- Create: `src/lib/actions/reminders.ts`
- Modify: `tests/guarded-actions.test.ts`

**Interfaces:**
- Consumes: `requireCategoryEnabled(supabase, userId, categoryKey)` from `src/lib/data/categories.ts` (existing; returns `{ ok: true } | { ok: false; error: string }`).
- Produces (read by Task 4): from `src/lib/data/reminders.ts` — `ReminderRuleView { id: string; label: string; remindAt: string; active: boolean }`, `getReminderRules(): Promise<ReminderRuleView[]>`. From `src/lib/actions/reminders.ts` — `ReminderResult = { ok: true; message: string } | { ok: false; error: string }`, `createReminder(input: unknown): Promise<ReminderResult>`, `setReminderActive(id: string, active: boolean): Promise<ReminderResult>`, `deleteReminder(id: string): Promise<ReminderResult>`.

- [ ] **Step 1: Write the data-fetch function**

Create `src/lib/data/reminders.ts`:

```ts
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';

export interface ReminderRuleView {
  id: string;
  label: string;
  /** 'HH:MM' - the stored `time` column comes back as 'HH:MM:SS'. */
  remindAt: string;
  active: boolean;
}

/** This user's own reminder rules, earliest time of day first. */
export async function getReminderRules(): Promise<ReminderRuleView[]> {
  if (!supabaseConfigured) return [];

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  const { data } = await supabase
    .from('reminder_rules')
    .select('id, label, remind_at, active')
    .eq('user_id', auth.user.id)
    .order('remind_at', { ascending: true });

  return (data ?? []).map((r) => ({
    id: r.id as string,
    label: r.label as string,
    remindAt: (r.remind_at as string).slice(0, 5),
    active: r.active as boolean,
  }));
}
```

- [ ] **Step 2: Write the actions**

Create `src/lib/actions/reminders.ts`:

```ts
'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { requireCategoryEnabled } from '@/lib/data/categories';

/**
 * Creating, pausing/resuming and deleting a user's own reminder rules.
 *
 * There is no updateReminder - delete and recreate is the only edit path
 * in this version (design spec section 4). Guard placement mirrors
 * toggleCategory one level down: creating a rule or resuming a paused one
 * extends the category's active state and is gated; pausing and deleting
 * reduce it and are always allowed, the same asymmetry deleteFoodLog and
 * updateFoodLog already establish for Fitness.
 */

export type ReminderResult = { ok: true; message: string } | { ok: false; error: string };

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM.');

const createSchema = z.object({
  label: z.string().trim().min(1).max(120),
  remindAt: timeSchema,
});

function notConfigured(): ReminderResult {
  return {
    ok: false,
    error: 'Supabase is not configured on this deployment, so there is nowhere to save this yet.',
  };
}

export async function createReminder(input: unknown): Promise<ReminderResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Enter a label and a valid time.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const guard = await requireCategoryEnabled(supabase, auth.user.id, 'reminders');
  if (!guard.ok) return { ok: false, error: guard.error };

  const { error } = await supabase.from('reminder_rules').insert({
    user_id: auth.user.id,
    label: parsed.data.label,
    remind_at: parsed.data.remindAt,
  });

  if (error) {
    console.error('reminder insert failed', error);
    return { ok: false, error: 'We could not save that.' };
  }

  revalidatePath('/reminders');
  return { ok: true, message: `${parsed.data.label} added.` };
}

export async function setReminderActive(id: string, active: boolean): Promise<ReminderResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return { ok: false, error: 'Unknown reminder.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  if (active) {
    const guard = await requireCategoryEnabled(supabase, auth.user.id, 'reminders');
    if (!guard.ok) return { ok: false, error: guard.error };
  }

  const { error } = await supabase
    .from('reminder_rules')
    .update({ active, updated_at: new Date().toISOString() })
    .eq('id', parsedId.data)
    .eq('user_id', auth.user.id);

  if (error) return { ok: false, error: 'We could not save that.' };

  revalidatePath('/reminders');
  return { ok: true, message: active ? 'Resumed.' : 'Paused.' };
}

export async function deleteReminder(id: string): Promise<ReminderResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: 'Unknown reminder.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  // The `user_id` filter is belt-and-braces: RLS already prevents deleting
  // someone else's row, and would reject this even without it.
  const { error } = await supabase
    .from('reminder_rules')
    .delete()
    .eq('id', parsed.data)
    .eq('user_id', auth.user.id);

  if (error) return { ok: false, error: 'We could not remove that.' };

  revalidatePath('/reminders');
  return { ok: true, message: 'Removed.' };
}
```

- [ ] **Step 3: Add the two gated exports to the guard regression test**

In `tests/guarded-actions.test.ts`, the `GUARDED_SITES` array currently ends with:

```ts
  { file: 'src/lib/actions/weekly-review.ts', exportName: 'reviewMyPlan' },
];
```

Add two entries so it reads:

```ts
  { file: 'src/lib/actions/weekly-review.ts', exportName: 'reviewMyPlan' },
  { file: 'src/lib/actions/reminders.ts', exportName: 'createReminder' },
  { file: 'src/lib/actions/reminders.ts', exportName: 'setReminderActive' },
];
```

Then, immediately after the existing `deleteFoodLog stays ungated` test (the last `it(...)` block in the file), add:

```ts
  it('deleteReminder stays ungated - deleting an existing reminder must not require an enabled category', () => {
    const source = readFileSync('src/lib/actions/reminders.ts', 'utf-8');
    const body = functionBody(source, 'deleteReminder');
    expect(body).not.toContain('requireCategoryEnabled(');
  });
```

`setReminderActive` calling `requireCategoryEnabled(` inside an `if (active)` branch still satisfies the existing per-site test (`expect(body).toContain('requireCategoryEnabled(')`), since that test only checks the call appears somewhere in the function body, not unconditionally — matching how `logMeasurement` and the other existing gated sites are checked today.

- [ ] **Step 4: Run the regression test**

Run: `npm test -- tests/guarded-actions.test.ts`
Expected: PASS, including the two new gated-site checks and the new ungated check.

- [ ] **Step 5: Verify live against the real project**

Following this codebase's established convention for I/O-heavy server actions (see `docs/superpowers/plans/2026-09-18-fitness-guard-phase3.md`), write a throwaway Node script in the scratchpad directory that:

1. Polyfills `WebSocket` the same way `tests/rls/harness.ts` does:
   ```ts
   import { WebSocket as NodeWebSocket } from 'ws';
   if (typeof globalThis.WebSocket === 'undefined') {
     (globalThis as { WebSocket?: unknown }).WebSocket = NodeWebSocket;
   }
   ```
2. Creates a disposable `@example.test` user (admin client, `email_confirm: true`), matching `createTestUser` in `tests/rls/harness.ts`.
3. Signs in as that user, confirms `createReminder({ label: 'x', remindAt: '08:00' })` is refused (category not enabled yet — a fresh user has no `reminders` row in `user_categories`).
4. Upserts `user_categories` to enable `reminders` for that user, confirms `createReminder` now succeeds and returns the inserted row's presence via `getReminderRules()`.
5. Confirms `setReminderActive(id, false)` succeeds even after disabling the `reminders` category again (pausing must never be gated), then confirms `setReminderActive(id, true)` is refused while disabled (resuming re-extends state and must be gated).
6. Confirms `deleteReminder(id)` succeeds regardless of the category's enabled state.
7. Deletes the test user (admin client) so nothing is left behind.

Report the actual results of running this script — not code inspection — in the task's commit message or report, exactly as Phase 3's Task 3 fix required after its first, insufficient attempt.

- [ ] **Step 6: Commit**

```bash
git add src/lib/data/reminders.ts src/lib/actions/reminders.ts tests/guarded-actions.test.ts
git commit -m "$(cat <<'EOF'
Add reminder data-fetch and the three reminder actions

createReminder and resuming via setReminderActive(id, true) are
gated on the reminders category; pausing and deleteReminder are not,
mirroring toggleCategory's own enable/disable asymmetry.

Verified against the live project: a disabled user's create and
resume are refused, pause and delete are not, matching the design
spec's guard table exactly.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

Do not write this commit message's verification claim until Step 5 has actually been run and its real output observed.

---

### Task 4: The `/reminders` page and the Profile update

**Files:**
- Create: `src/components/reminders-panel.tsx`
- Create: `src/app/(app)/reminders/page.tsx`
- Modify: `src/app/(app)/profile/page.tsx:68`

**Interfaces:**
- Consumes: `ReminderRuleView` and `getReminderRules()` from `src/lib/data/reminders.ts`; `createReminder`, `setReminderActive`, `deleteReminder` from `src/lib/actions/reminders.ts` (all from Task 3). `Panel`, `PageHeader`, `Section`, `Button`, `Field`, `inputClass`, `inputStyle`, `Alert`, `EmptyState` from `src/components/ui.tsx` (existing).
- Produces: `RemindersPanel({ rules }: { rules: ReminderRuleView[] })` from `src/components/reminders-panel.tsx`. No other task consumes this.

- [ ] **Step 1: Write the panel component**

Create `src/components/reminders-panel.tsx`:

```tsx
'use client';

import { useState, useTransition } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { Alert, Button, EmptyState, Field, inputClass, inputStyle } from '@/components/ui';
import { createReminder, deleteReminder, setReminderActive } from '@/lib/actions/reminders';
import type { ReminderRuleView } from '@/lib/data/reminders';

/**
 * A user's own daily reminders: list, pause/resume, delete, and a simple
 * add form. Reuses CommitmentsPanel's list/add-form shape rather than
 * inventing a new one.
 */
export function RemindersPanel({ rules }: { rules: ReminderRuleView[] }) {
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function run(id: string, fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) {
    setBusyId(id);
    setState(null);
    startTransition(async () => {
      const result = await fn();
      startTransition(() => {
        setState({ ok: result.ok, text: result.ok ? (result.message ?? '') : (result.error ?? '') });
        setBusyId(null);
      });
    });
  }

  return (
    <div>
      {rules.length === 0 ? (
        <EmptyState
          title="No reminders yet"
          detail="Add one below - a label and a time - and it will show up here every day."
        />
      ) : (
        <ul>
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="flex items-center justify-between gap-3 border-b py-2.5 first:pt-0 last:border-0 last:pb-0"
              style={{ borderColor: 'var(--line)' }}
            >
              <div className="min-w-0">
                <span
                  className="text-sm font-medium"
                  style={{ color: rule.active ? 'var(--fg)' : 'var(--fg-subtle)' }}
                >
                  {rule.label}
                </span>
                <span className="ml-2 text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
                  {rule.remindAt}
                  {rule.active ? '' : ' · paused'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId !== null}
                  onClick={() => run(rule.id, () => setReminderActive(rule.id, !rule.active))}
                >
                  {busyId === rule.id ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden />
                  ) : rule.active ? (
                    'Pause'
                  ) : (
                    'Resume'
                  )}
                </Button>

                <button
                  type="button"
                  aria-label={`Delete ${rule.label}`}
                  disabled={busyId !== null}
                  onClick={() => run(rule.id, () => deleteReminder(rule.id))}
                  className="flex size-9 cursor-pointer items-center justify-center rounded-[10px]"
                  style={{ color: 'var(--fg-subtle)' }}
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {state ? (
        <div className="mt-3">
          <Alert tone={state.ok ? 'success' : 'error'}>{state.text}</Alert>
        </div>
      ) : null}

      {adding ? (
        <AddForm
          onDone={(result) => {
            setState(result);
            if (result.ok) setAdding(false);
          }}
        />
      ) : (
        <Button className="mt-4" variant="ghost" fullWidth onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> Add a reminder
        </Button>
      )}
    </div>
  );
}

function AddForm({ onDone }: { onDone: (r: { ok: boolean; text: string }) => void }) {
  const [label, setLabel] = useState('');
  const [time, setTime] = useState('08:00');
  const [saving, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await createReminder({ label, remindAt: time });
      startTransition(() => {
        onDone({ ok: result.ok, text: result.ok ? result.message : result.error });
        if (result.ok) setLabel('');
      });
    });
  }

  return (
    <div
      className="mt-4 space-y-3 p-3.5"
      style={{ background: 'var(--bg)', borderRadius: 'var(--radius-control)' }}
    >
      <Field label="Remind me to…" htmlFor="r-label">
        <input
          id="r-label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={120}
          placeholder="Take the evening tablets"
          className={inputClass}
          style={inputStyle}
        />
      </Field>

      <Field label="At what time?" htmlFor="r-time">
        <input
          id="r-time"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className={`data ${inputClass}`}
          style={inputStyle}
        />
      </Field>

      <Button fullWidth disabled={saving || !label.trim()} onClick={submit}>
        {saving ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden /> Saving…
          </>
        ) : (
          'Add it'
        )}
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: Write the page**

Create `src/app/(app)/reminders/page.tsx`:

```tsx
import { Panel, PageHeader, Section } from '@/components/ui';
import { RemindersPanel } from '@/components/reminders-panel';
import { getReminderRules } from '@/lib/data/reminders';

export const metadata = { title: 'Reminders — FitCoach' };

/**
 * Not route-guarded by category the way Fitness is - matching /money, the
 * other no-setup category. Only the write-path actions are gated; direct
 * navigation here while the category is off shows an empty, harmless list.
 */
export default async function RemindersPage() {
  const rules = await getReminderRules();

  return (
    <>
      <PageHeader title="Reminders" lede="Daily nudges, at whatever time suits you." />

      <Panel>
        <Section title="Your reminders">
          <RemindersPanel rules={rules} />
        </Section>
      </Panel>
    </>
  );
}
```

- [ ] **Step 3: Update the Profile page**

In `src/app/(app)/profile/page.tsx`, line 68 currently reads:

```ts
              const hasPage = c.key === 'money';
```

Change it to:

```ts
              const hasPage = c.key === 'money' || c.key === 'reminders';
```

No other line in this file changes — the surrounding `ProfileToggle` / `Unavailable` branching already handles any category once `hasPage` is true.

- [ ] **Step 4: Run the full test suite**

Run: `npm test`
Expected: PASS. No existing test touches Profile's rendering logic directly (it's a Server Component with no unit test), so this step is a compile/regression check, not new coverage.

- [ ] **Step 5: Manual verification**

Start the dev server (`npm run dev`), sign in as a real or test account, enable "Reminders" from `/profile`, then on `/reminders`: add a reminder, confirm it appears with its time; pause it and confirm the row shows "· paused"; resume it; delete it and confirm the row disappears. Confirm `/profile` now shows a working toggle for Reminders instead of "Not available yet."

- [ ] **Step 6: Commit**

```bash
git add src/components/reminders-panel.tsx "src/app/(app)/reminders/page.tsx" "src/app/(app)/profile/page.tsx"
git commit -m "$(cat <<'EOF'
Add the /reminders page and give Reminders a real Profile toggle

Reuses CommitmentsPanel's list/add-form shape and ProfileToggle's
existing switch mechanism - no new UI patterns for this category.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Cron integration

**Files:**
- Modify: `src/app/api/cron/daily/route.ts`

**Interfaces:**
- Consumes: `planReminderNotifications(rules: ReminderRule[], timezone: string, now: Date): PlannedReminder[]` and the `ReminderRule` type from `src/lib/engines/reminders.ts` (Task 2). Reads table `public.reminder_rules` (Task 1) and `public.profiles.timezone` (existing column). Writes table `public.notifications` (existing).
- Produces: nothing further tasks depend on — this is the last task in the plan.

- [ ] **Step 1: Add the import**

At the top of `src/app/api/cron/daily/route.ts`, line 5 currently reads:

```ts
import { planCommitmentNotifications } from '@/lib/engines/notify';
```

Add a new import line directly after it:

```ts
import { planReminderNotifications, type ReminderRule } from '@/lib/engines/reminders';
```

- [ ] **Step 2: Add the reminders block after the commitment loop**

The commitment loop currently ends at line 149-150:

```ts
      if (error) console.error('notification insert failed', userId, error);
      else raised += inserted?.length ?? 0;
    }

    console.log(`daily job: ${scanned} users scanned, up to ${raised} notifications raised`);
    return NextResponse.json({ ok: true, scanned, raised });
```

Replace those five lines with:

```ts
      if (error) console.error('notification insert failed', userId, error);
      else raised += inserted?.length ?? 0;
    }

    /*
     * Reminders: a separate pass, not merged into the loop above. That loop
     * only iterates users who have commitments - a user with reminders but
     * no commitments would otherwise never be scanned at all.
     */
    let remindersScanned = 0;
    let remindersRaised = 0;

    const { data: ruleRows } = await supabase
      .from('reminder_rules')
      .select('id, user_id, label, remind_at')
      .eq('active', true);

    const rulesByUser = new Map<string, ReminderRule[]>();
    for (const row of ruleRows ?? []) {
      const userId = row.user_id as string;
      const list = rulesByUser.get(userId) ?? [];
      list.push({
        id: row.id as string,
        label: row.label as string,
        remindAt: (row.remind_at as string).slice(0, 5),
      });
      rulesByUser.set(userId, list);
    }

    for (const [userId, rules] of rulesByUser) {
      remindersScanned += 1;

      const { data: profile } = await supabase
        .from('profiles')
        .select('timezone')
        .eq('user_id', userId)
        .maybeSingle();

      const planned = planReminderNotifications(rules, profile?.timezone ?? 'Asia/Kolkata', today);
      if (planned.length === 0) continue;

      const { data: inserted, error: reminderError } = await supabase
        .from('notifications')
        .upsert(
          planned.map((p) => ({
            user_id: userId,
            kind: 'reminder',
            title: p.label,
            body: 'A reminder you set is due.',
            deep_link: '/reminders',
            dedupe_key: p.dedupeKey,
            scheduled_at: p.scheduledAt,
            status: 'scheduled',
          })),
          { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true },
        )
        .select('id');

      if (reminderError) console.error('reminder insert failed', userId, reminderError);
      else remindersRaised += inserted?.length ?? 0;
    }

    console.log(
      `daily job: ${scanned} users scanned, up to ${raised} notifications raised; ` +
        `${remindersScanned} users with active reminders, up to ${remindersRaised} reminders raised`,
    );
    return NextResponse.json({
      ok: true,
      scanned,
      raised,
      remindersScanned,
      remindersRaised,
    });
```

Note the reminder rows are inserted with `status: 'scheduled'` rather than `'sent'` (unlike the commitment block above it) — `scheduled_at` for a reminder is genuinely in the future relative to when this cron runs, so `'scheduled'` matches what actually happened, and `getInbox()`'s filter is on `scheduled_at`, not `status`, so this has no effect on when it becomes visible.

- [ ] **Step 3: Type-check and run the full test suite**

Run: `npm test`
Expected: PASS. `tests/reminders.test.ts` and `tests/notify.test.ts` are both unaffected by this route file change; this step catches any TypeScript mismatch between the route's mapping and `ReminderRule`/`PlannedReminder`'s actual field names.

Also run `npx tsc --noEmit` (or the project's existing type-check script, if `package.json` defines one under a different name) to catch a type error the test suite wouldn't — this route file has no dedicated test.

- [ ] **Step 4: Verify live against the real project**

Using the same disposable-`@example.test`-account technique as Task 3's Step 5:

1. Create a test user, enable the `reminders` category, and use `createReminder` to add a rule with `remindAt` set a few minutes in the past relative to the current server time (so its `scheduledAt` will already be `<=` now).
2. Set that user's `profiles.timezone` to a known zone (or leave the default `Asia/Kolkata`).
3. Call the cron endpoint directly with the correct `Authorization: Bearer <CRON_SECRET>` header (matching how the existing commitment path would be tested, per this route's own auth check), or invoke the route's logic directly in a script using the service-role client — whichever this environment's existing verification scripts for this route already do; if none exist, a direct service-role script mirroring the route's own reminders block is sufficient.
4. Confirm a `notifications` row was created with `kind = 'reminder'`, `dedupe_key` matching the expected `reminder:<rule id>:<today's date in the zone>` format, and `scheduled_at` in the past.
5. Confirm calling it again does not create a second row for the same rule (the `ignoreDuplicates` unique-index behavior).
6. Confirm `getInbox()` for that user now includes the reminder.
7. Delete the test user and its rows.

Report the actual results of running this verification in the commit message.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/cron/daily/route.ts"
git commit -m "$(cat <<'EOF'
Wire reminders into the daily cron

A second, self-contained pass after the existing commitment loop -
not merged into it, since that loop only scans users with
commitments. Reminder rows land in notifications with status
'scheduled' (their scheduled_at is genuinely in the future), reusing
the same onConflict + ignoreDuplicates dedup as commitment alerts.

Verified against the live project: a rule due in the past produces
one notification row, a second cron pass does not duplicate it, and
getInbox() surfaces it once its scheduled_at has arrived.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

Do not write this commit message's verification claim until Step 4 has actually been run and its real output observed.

---

## Final check

After Task 5, Phase 4b is feature-complete: a user can enable Reminders from `/profile`, add/pause/resume/delete rules on `/reminders`, and the daily cron will raise due ones into the same inbox Money's bill alerts already use. Use `superpowers:finishing-a-development-branch` once all five tasks are committed and the full test suite (`npm test`) is green.
