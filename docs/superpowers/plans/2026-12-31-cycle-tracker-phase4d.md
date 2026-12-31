# Period Tracker (Cycle, sub-phase 4d) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Cycle category: day-by-day period logging, a next-period range, symptom check-ins, a Dashboard tile, privacy controls, and links into Today and Progress.

**Architecture:** One `cycle_days` row per logged day. A pure engine (`src/lib/engines/cycle.ts`) derives periods, cycle lengths, the prediction and "today" flags from those rows. A data loader feeds the `/cycle` page, the Dashboard, Today and Progress. Server actions follow the Reminders guard rule.

**Tech Stack:** Next.js 16.3 App Router (server components + server actions), Supabase Postgres with RLS, TypeScript, zod, Vitest, Tailwind with the aubergine tokens in `src/app/globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-31-cycle-tracker-design.md` (read it before starting; section numbers below refer to it).

## Global Constraints

- Read the relevant page in `node_modules/next/dist/docs/` before writing a route or server action (`AGENTS.md`).
- Engines in `src/lib/engines/` do no I/O and never read the clock; callers pass `today` as `'YYYY-MM-DD'`.
- "Today" is the user's local date from `profiles.timezone` (default `'Asia/Kolkata'`), never the server's.
- Never compute, show or imply fertile days, ovulation or "safe days". No "luteal" wording anywhere new.
- No cycle data reaches the AI coach: nothing under `src/lib/ai/`, `src/lib/coach/`, `src/lib/data/coach.ts` or `src/app/api/coach/` may import `@/lib/data/cycle` or mention `cycle_days`.
- Turning Cycle off never deletes data. Only `deleteAllCycleData()` deletes.
- Copy is plain and specific: no emoji, no cheerleading. Labels in sentence case.
- Reuse `Panel`, `Section`, `PageHeader`, `Why`, `Stat`, `Alert`, `EmptyState` from `src/components/ui.tsx` and the CSS variables (`--primary`, `--primary-light`, `--primary-dark`, `--fg-muted`, `--fg-subtle`); no ad-hoc hex colours except a pink for Cycle defined once as a CSS variable if needed.
- Controls are at least 44px tall.
- Commit after each task, messages in the repo's plain style, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Rows arrive unsorted or with gaps of several months** (e.g. a user logs a period from last March, then today). The engine must sort, and a gap over 60 days must show as an uncounted cycle, not skew the range.
2. **Logging a future date** (client clock ahead, or a crafted request). `saveCycleDay` must refuse it, judged against the user's local date.
3. **A local date near midnight in a non-IST zone.** "Today" must be the user's calendar date; a period logged at 00:30 local must land on that date.
4. **A period still running today** (flow logged today). Day of cycle counts from its start, `inPeriod` is true, and the prediction is for the *next* period, not this one.
5. **Everything deleted, or Cycle turned off and back on.** The page, Dashboard tile and Today links must fall back cleanly (no prediction, no stale "due soon").

Tests pinning these are in Tasks 2, 3 and 4.

---

### Task 1: `cycle_days` table, drop `cycle_logs`

**Files:**
- Create: `supabase/migrations/20261231120000_cycle_days.sql`
- Modify: `tests/rls/harness.ts:161` (replace `'cycle_logs'` with `'cycle_days'`)

**Interfaces:**
- Produces: table `public.cycle_days (id, user_id, day date, flow text null, symptoms text[], created_at, updated_at)`, unique `(user_id, day)`.

- [ ] **Step 1: Write the migration.** Use the SQL in spec §1 exactly (flow check list `'spotting','light','medium','heavy'`; symptoms check `<@ array['cramps','bloating','headache','low_energy','mood','acne']`). Add the `private.touch_updated_at()` trigger and the four own-row policies, copying the shape of `supabase/migrations/20260919120000_reminder_rules.sql`. Add `drop table if exists public.cycle_logs;` with a comment that nothing in `src/` used it (spec §1). Header comment points at the spec.
- [ ] **Step 2: Update `OWNER_TABLES`** in `tests/rls/harness.ts`.
- [ ] **Step 3: Check the linked database for `cycle_logs` rows** before applying: `select count(*) from public.cycle_logs;`. If it can't be reached (STATUS.md says the linked project may not resolve), note that in the commit message and don't apply. If the count is above 0, stop and ask the user (spec §1).
- [ ] **Step 4: Run** `npm run typecheck && npm test`. Expected: all pass (no app code changed yet).
- [ ] **Step 5: Commit** "Add the cycle_days table and drop the unused cycle_logs".

---

### Task 2: The cycle engine

**Files:**
- Create: `src/lib/engines/cycle.ts`
- Test: `tests/cycle.test.ts`

**Interfaces:**
- Produces (all exported from `src/lib/engines/cycle.ts`):

```ts
export const FLOWS = ['spotting', 'light', 'medium', 'heavy'] as const;
export const SYMPTOMS = ['cramps', 'bloating', 'headache', 'low_energy', 'mood', 'acne'] as const;
export type Flow = (typeof FLOWS)[number];
export type Symptom = (typeof SYMPTOMS)[number];
export const SYMPTOM_LABELS: Record<Symptom, string>; // 'Cramps','Bloating','Headache','Low energy','Mood changes','Acne'

export interface CycleDay { day: string; flow: Flow | null; symptoms: Symptom[] }
export interface Period { start: string; end: string }
export interface CycleLength { start: string; days: number; counted: boolean }
export interface Prediction {
  from: string; to: string;
  tier: 'typical' | 'rough' | 'personal';
  basedOn: number; // counted cycles used
}
export interface CycleToday {
  tracked: boolean;      // at least one period logged
  inPeriod: boolean;
  todayFlow: Flow | null;
  todaySymptoms: Symptom[];
  nearPeriod: boolean;
}
export interface CycleView {
  periods: Period[];          // oldest first
  cycles: CycleLength[];      // every completed cycle, oldest first
  prediction: Prediction | null;
  dayOfCycle: number | null;
  late: boolean;
  today: CycleToday;
}

export function findPeriods(days: CycleDay[]): Period[];
export function buildCycleView(days: CycleDay[], today: string): CycleView;
export function isLoggableDay(day: string, today: string): boolean; // valid YYYY-MM-DD and day <= today
```

Named constants (exported, so tests and later tuning use them): `MIN_COUNTED_DAYS = 15`, `MAX_COUNTED_DAYS = 60`, `MAX_CYCLES_USED = 6`, `TYPICAL_MIN_DAYS = 21`, `TYPICAL_MAX_DAYS = 35`, `ROUGH_SPREAD_DAYS = 3`, `MIN_SPREAD_DAYS = 2`, `PERSONAL_AFTER_CYCLES = 3`, `NEAR_BEFORE_DAYS = 5`, `NEAR_AFTER_RANGE_DAYS = 2`.

- [ ] **Step 1: Write the failing tests** in `tests/cycle.test.ts`. Use local test helpers `d(day, flow, symptoms = [])` and `addDaysForTest(day, n)` (UTC date arithmetic, test file only). Group related lines into `it` blocks:

```ts
// findPeriods
expect(findPeriods([d('2026-11-01','spotting')])).toEqual([]);                       // spotting alone never starts one
expect(findPeriods([d('2026-11-01','medium'), d('2026-11-02','light'), d('2026-11-04','light')]))
  .toEqual([{ start: '2026-11-01', end: '2026-11-04' }]);                            // one gap day doesn't end it
expect(findPeriods([d('2026-11-01','heavy'), d('2026-11-04','light')]))
  .toEqual([{ start: '2026-11-01', end: '2026-11-01' }, { start: '2026-11-04', end: '2026-11-04' }]); // two-day gap splits
expect(findPeriods([d('2026-11-01','heavy'), d('2026-11-02','spotting'), d('2026-11-03','light')]))
  .toEqual([{ start: '2026-11-01', end: '2026-11-03' }]);                            // spotting counts as a gap day
expect(findPeriods([d('2026-12-01','light'), d('2026-11-01','heavy')]).map(p => p.start))
  .toEqual(['2026-11-01', '2026-12-01']);                                            // unsorted input (Review Focus 1)

// prediction tiers (today well inside the range so `late` is false)
// none logged
expect(buildCycleView([], '2026-12-31').prediction).toBeNull();
// one period: typical 21-35 from its start
expect(buildCycleView([d('2026-12-20','medium')], '2026-12-31').prediction)
  .toEqual({ from: '2027-01-10', to: '2027-01-24', tier: 'typical', basedOn: 0 });
// two periods 28 days apart: rough, mean ± 3
expect(buildCycleView([d('2026-11-22','medium'), d('2026-12-20','medium')], '2026-12-31').prediction)
  .toEqual({ from: '2027-01-14', to: '2027-01-20', tier: 'rough', basedOn: 1 });
// four periods at 28, 30, 26 days: personal, mean 28 ± max(2, round(sd 1.63)) = ± 2
expect(buildCycleView(['2026-09-25','2026-10-23','2026-11-22','2026-12-18'].map(s => d(s,'medium')), '2026-12-31').prediction)
  .toEqual({ from: '2027-01-13', to: '2027-01-17', tier: 'personal', basedOn: 3 });
// only the 6 most recent counted cycles are used
const eight = Array.from({ length: 8 }, (_, i) => d(addDaysForTest('2026-05-01', i * 28), 'medium'));
expect(buildCycleView(eight, '2026-12-31').prediction?.basedOn).toBe(6);
// a 70-day gap is shown but not counted (Review Focus 1)
const v = buildCycleView([d('2026-08-01','medium'), d('2026-10-10','medium'), d('2026-11-07','medium')], '2026-11-20');
expect(v.cycles).toEqual([{ start: '2026-08-01', days: 70, counted: false }, { start: '2026-10-10', days: 28, counted: true }]);
expect(v.prediction?.tier).toBe('rough'); expect(v.prediction?.basedOn).toBe(1);

// dayOfCycle, late, period running today (Review Focus 4)
expect(buildCycleView([d('2026-12-20','medium')], '2026-12-31').dayOfCycle).toBe(12);
expect(buildCycleView([d('2026-11-01','medium')], '2026-12-31').late).toBe(true);     // typical range ends 2026-12-06
expect(buildCycleView([d('2026-11-01','medium')], '2026-12-06').late).toBe(false);    // last day of the range is not late
// flow logged today: inPeriod true, dayOfCycle counts from today's period start, prediction is for the next one
const run = buildCycleView([d('2026-11-30','medium'), d('2026-12-30','heavy'), d('2026-12-31','heavy', ['cramps'])], '2026-12-31');
expect(run.today).toMatchObject({ inPeriod: true, todayFlow: 'heavy', todaySymptoms: ['cramps'] });
expect(run.dayOfCycle).toBe(2); expect(run.prediction!.from).toBe('2027-01-26');    // 30-day cycle ± 3

// nearPeriod boundaries (prediction 2027-01-14..2027-01-20 from the two-period case)
const two = [d('2026-11-22','medium'), d('2026-12-20','medium')];
const near = (t: string) => buildCycleView(two, t).today.nearPeriod;
expect(near('2027-01-08')).toBe(false); expect(near('2027-01-09')).toBe(true);     // from − 5
expect(near('2027-01-22')).toBe(true);  expect(near('2027-01-23')).toBe(false);    // to + 2
expect(near('2026-12-21')).toBe(true);  expect(near('2026-12-22')).toBe(false);    // day 2 / day 3 of the period
// Review Focus 5
expect(buildCycleView([], '2026-12-31').today)
  .toEqual({ tracked: false, inPeriod: false, todayFlow: null, todaySymptoms: [], nearPeriod: false });

// isLoggableDay (Review Focus 2)
expect(isLoggableDay('2026-12-31', '2026-12-31')).toBe(true);
expect(isLoggableDay('2027-01-01', '2026-12-31')).toBe(false);
expect(isLoggableDay('2026-02-30', '2026-12-31')).toBe(false);
expect(isLoggableDay('31/12/2026', '2026-12-31')).toBe(false);
```

- [ ] **Step 2: Run** `npx vitest run tests/cycle.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/lib/engines/cycle.ts`.** Date arithmetic on `'YYYY-MM-DD'` strings via `Date.UTC` (private `addDays`, `daysBetween`); no `new Date()` without arguments. Rules not fixed by the signatures:
  - A period is a run of `light|medium|heavy` days; a gap of exactly one day (missing, or `spotting`) inside a run is bridged.
  - Cycle length = next period start minus this start. `counted` = within `[MIN_COUNTED_DAYS, MAX_COUNTED_DAYS]`.
  - Base for the prediction = latest period start. Counted cycles used = last `MAX_CYCLES_USED` counted ones. With 0 counted: `typical` (start + 21 .. start + 35). With 1–2: `rough`, round(mean) ± 3. With 3+: `personal`, round(mean) ± max(2, round(population sd)).
  - `late` = prediction exists and `today > prediction.to`.
  - `inPeriod` = today falls within some period's `[start, end]`.
  - `nearPeriod` = (prediction exists and today within `[from − 5, to + 2]`) or `dayOfCycle` is 1 or 2.
  - `dayOfCycle` = days since latest period start + 1, or null with no period.
- [ ] **Step 4: Run** `npx vitest run tests/cycle.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** "Add the pure cycle engine".

---

### Task 3: Local date helper and the cycle data loader

**Files:**
- Modify: `src/lib/local-time.ts` (add `localDate`)
- Modify: `src/lib/engines/reminders.ts:38-53` (use `localDate` instead of the private `todayDateInZone`; behaviour unchanged)
- Create: `src/lib/data/cycle.ts`
- Create: `src/lib/sample-cycle.ts`
- Test: `tests/local-time.test.ts` (extend)

**Interfaces:**
- Consumes: `buildCycleView`, `CycleDay`, `CycleView`, `CycleToday` from Task 2.
- Produces:

```ts
// src/lib/local-time.ts
export function localDate(timezone: string, now: Date = new Date()): string; // 'YYYY-MM-DD'; bad zone -> server UTC date

// src/lib/data/cycle.ts
export interface CycleData extends CycleView { days: CycleDay[]; todayDate: string; isSample: boolean }
export async function getCycleData(): Promise<CycleData>;        // for /cycle and the Dashboard
export async function getCycleToday(): Promise<CycleToday | null>; // null when Cycle is off or signed out

// src/lib/sample-cycle.ts
export function sampleCycleDays(today: string): CycleDay[]; // 4 periods ~28 days apart ending before today, some symptoms
```

Note: `localDate` reads no clock unless `now` is omitted, matching `localClock`; reminders.ts is an engine, so it must keep passing `now` explicitly.

- [ ] **Step 1: Write failing tests** in `tests/local-time.test.ts` (Review Focus 3):

```ts
expect(localDate('Asia/Kolkata', new Date('2026-12-30T18:45:00Z'))).toBe('2026-12-31'); // 00:15 IST
expect(localDate('America/New_York', new Date('2026-12-31T03:00:00Z'))).toBe('2026-12-30');
expect(localDate('Not/AZone', new Date('2026-12-31T03:00:00Z'))).toBe('2026-12-31');
```

- [ ] **Step 2: Run** `npx vitest run tests/local-time.test.ts tests/reminders.test.ts`. Expected: the new tests FAIL; reminders tests pass.
- [ ] **Step 3: Implement `localDate`** (move `todayDateInZone`'s `en-CA` Intl body into it), switch `reminders.ts` to import it.
- [ ] **Step 4: Run** the same command. Expected: all PASS.
- [ ] **Step 5: Implement `getCycleData` and `getCycleToday`** in `src/lib/data/cycle.ts`. Sample path (no Supabase or no user): `sampleCycleDays(localDate('Asia/Kolkata'))`, `isSample: true`. Real path: read `profiles.timezone` and `cycle_days` rows from the last 400 days (`day >= localDate − 400`), map to `CycleDay`, run `buildCycleView`. `getCycleToday` returns null unless `getEnabledCategories` includes `'cycle'`; it never returns sample data.
- [ ] **Step 6: Run** `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 7: Commit** "Add localDate and the cycle data loader".

---

### Task 4: Cycle actions, guard and coach-isolation tests

**Files:**
- Create: `src/lib/actions/cycle.ts`
- Modify: `tests/guarded-actions.test.ts` (add sites and ungated checks)
- Create: `tests/coach-no-cycle-data.test.ts`

**Interfaces:**
- Consumes: `FLOWS`, `SYMPTOMS`, `isLoggableDay` (Task 2); `localDate` (Task 3); `requireCategoryEnabled` from `src/lib/data/categories.ts`.
- Produces:

```ts
export type CycleResult = { ok: true; message: string } | { ok: false; error: string };
export async function saveCycleDay(input: unknown): Promise<CycleResult>; // { day, flow: Flow|null, symptoms: Symptom[] }
export async function clearCycleDay(day: string): Promise<CycleResult>;
export async function deleteAllCycleData(): Promise<CycleResult>;
```

- [ ] **Step 1: Write failing tests.**
  - In `tests/guarded-actions.test.ts` add `{ file: 'src/lib/actions/cycle.ts', exportName: 'saveCycleDay' }` to `GUARDED_SITES`, and two `it`s asserting `clearCycleDay` and `deleteAllCycleData` bodies do **not** contain `requireCategoryEnabled(` (same shape as the `updateFoodLog` test).
  - `tests/coach-no-cycle-data.test.ts`: read every `.ts` file under `src/lib/ai`, `src/lib/coach`, `src/app/api/coach` plus `src/lib/data/coach.ts`; expect none to contain `'@/lib/data/cycle'`, `'cycle_days'` or `'@/lib/engines/cycle'`.
- [ ] **Step 2: Run** `npx vitest run tests/guarded-actions.test.ts tests/coach-no-cycle-data.test.ts`. Expected: guard tests FAIL (file missing); coach test PASS.
- [ ] **Step 3: Implement the actions**, copying `src/lib/actions/reminders.ts`'s structure (`notConfigured`, auth check, `revalidatePath`). zod schema: `day` string, `flow` `z.enum(FLOWS).nullable()`, `symptoms` `z.array(z.enum(SYMPTOMS)).max(6)` deduplicated. `saveCycleDay`: guard on `'cycle'`, read the user's timezone, refuse with "You can't log a day that hasn't happened yet." unless `isLoggableDay(day, localDate(tz))`; if `flow === null && symptoms.length === 0` delete the row, otherwise upsert on `user_id,day`. `deleteAllCycleData` deletes every row for the user. All three revalidate `/cycle`, `/dashboard`, `/today`, `/progress`.
- [ ] **Step 4: Run** `npx vitest run tests/guarded-actions.test.ts tests/coach-no-cycle-data.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** "Add the cycle server actions".

---

### Task 5: The `/cycle` page

**Files:**
- Create: `src/app/(app)/cycle/page.tsx` (server component)
- Create: `src/components/cycle/cycle-calendar.tsx` (client: month grid, selection, day editor)
- Create: `src/components/cycle/cycle-history.tsx` (server: last 6 cycles as bars)
- Create: `src/components/cycle/delete-cycle-data.tsx` (client: two-step confirm)

**Interfaces:**
- Consumes: `getCycleData()` (Task 3); `saveCycleDay`, `clearCycleDay`, `deleteAllCycleData` (Task 4); `SYMPTOM_LABELS`, `FLOWS`, `SYMPTOMS` (Task 2).
- Produces: route `/cycle`. Registry entry already exists (`route: '/cycle'`), so navigation picks it up automatically.

Layout and copy follow spec §4's sketch:
- `PageHeader` "Cycle". `SampleBanner` when `isSample`; all controls disabled in sample mode with "Sign in to log your own days."
- Accent panel (`Panel feature`): "Day N of your cycle" (or "Log your last period to see when the next one is likely." with no history); "Next period likely 9–13 Jan" formatted with `date-fns` `format(…, 'd MMM')`, same-month range as "9–13 Jan"; a tier line: `typical` → "rough: based on typical cycles, not yet yours", `rough` → "rough: based on N cycle(s)", `personal` → none; when `late` → "Your period is later than this range." A "Period started today" button calls `saveCycleDay({ day: todayDate, flow: 'medium', symptoms: [] })`.
- Calendar: Monday-first month grid, previous/next month buttons (no navigation past the current month), each day shows flow (filled dot by intensity), symptoms-only (small dot), and the predicted range as a soft band. Future days are not selectable. Selecting a day opens the editor panel below (defaults to today): flow pills "None, Spotting, Light, Medium, Heavy" and six symptom pills; each tap saves immediately via `saveCycleDay` and shows the action's error inline. No ovulation marker of any kind.
- History: last 6 entries of `cycles` as horizontal bars with `%` width relative to the longest, label "N days"; uncounted ones muted with "not counted, may be a missed log"; average of counted ones below.
- Privacy panel: "Only you can see this. Turning Cycle off in Profile keeps your data; this button deletes it." A "Delete all period data" button → "This removes every day you've logged. It can't be undone." → confirm.

- [ ] **Step 1: Read** `node_modules/next/dist/docs/` pages on server actions and client components used from server components.
- [ ] **Step 2: Build the four files.**
- [ ] **Step 3: Run** `npm run typecheck && npm run lint`. Expected: no errors.
- [ ] **Step 4: Check in a browser** in sample mode (`NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= npx next dev -p 3124`, open `/cycle` at 412px wide): sample banner, Day N, a range, calendar with dots and band, history bars, controls disabled. Screenshot for the review.
- [ ] **Step 5: Commit** "Add the Cycle page".

---

### Task 6: Profile switch and Dashboard tile

**Files:**
- Modify: `src/app/(app)/profile/page.tsx:69` (`hasPage` includes `'cycle'`; update the doc comment that says Cycle is unavailable)
- Modify: `src/components/profile-toggle.tsx` doc comment (list Cycle)
- Modify: `src/app/(app)/dashboard/page.tsx` (cycle summary)
- Create: `src/lib/engines/cycle-summary.ts`
- Test: `tests/cycle.test.ts` (extend)

**Interfaces:**
- Consumes: `CycleView` (Task 2), `getCycleData()` (Task 3).
- Produces: `export function cycleSummary(view: CycleView): string` in `src/lib/engines/cycle-summary.ts`.

- [ ] **Step 1: Write failing tests:**

```ts
expect(cycleSummary(buildCycleView([], '2026-12-31'))).toBe('Log your last period to start');
expect(cycleSummary(buildCycleView([d('2026-11-22','medium'), d('2026-12-20','medium')], '2026-12-31')))
  .toBe('Day 12 of your cycle · next period around 14–20 Jan');
expect(cycleSummary(buildCycleView([d('2026-11-01','medium')], '2026-12-31')))
  .toBe('Day 61 of your cycle · later than expected');
```

- [ ] **Step 2: Run** `npx vitest run tests/cycle.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement `cycleSummary`** (format ranges as `d–d MMM`, or `d MMM – d MMM` across months), wire it into the Dashboard when `enabledKeys.has('cycle')`, and enable the Profile switch.
- [ ] **Step 4: Run** `npx vitest run tests/cycle.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** "Give Cycle a Profile switch and a Dashboard tile".

---

### Task 7: Links on Today and Progress

**Files:**
- Modify: `src/app/(app)/(fitness)/today/page.tsx` (load `getCycleToday()` in the existing `Promise.all`; Weight, workout and Hydration lines)
- Modify: `src/components/next-step.tsx` (optional `cycleNote?: string` prop rendered as one muted line)
- Modify: `src/lib/engines/adaptation.ts:249-250, 344` (rename `inLutealPhase` → `nearPeriod`)
- Modify: `tests/adaptation.test.ts:116-151` (rename in the four inputs; add one test)
- Modify: `src/app/(app)/(fitness)/progress/page.tsx:46-54` (wire both inputs)

**Interfaces:**
- Consumes: `getCycleToday(): Promise<CycleToday | null>` (Task 3).
- Produces: `PlateauInput.nearPeriod: boolean` (renamed from `inLutealPhase`).

- [ ] **Step 1: Write the failing test** in `tests/adaptation.test.ts`: with `cycleTracked: true, nearPeriod: true` the result's checks include one labelled `'Cycle phase'` whose `finding` contains neither `luteal` nor `ovulat` (case-insensitive); rename the four existing inputs.
- [ ] **Step 2: Run** `npx vitest run tests/adaptation.test.ts`. Expected: FAIL (type error / unknown property).
- [ ] **Step 3: Rename** in `adaptation.ts`. Change the finding to: "Your period is due soon or under way. Water retention around it commonly masks fat loss on the scale, and it usually passes within a week."
- [ ] **Step 4: Run** `npx vitest run tests/adaptation.test.ts`. Expected: PASS.
- [ ] **Step 5: Wire Progress:** `const cycle = await getCycleToday();` then `cycleTracked: cycle?.tracked ?? false`, `nearPeriod: !!cycle && (cycle.nearPeriod || cycle.inPeriod)`, and pass `{ menstrualPhase: <same> }` to `explainShortTermChange`.
- [ ] **Step 6: Wire Today** (only when `getCycleToday()` is non-null; it is null when Cycle is off):
  - Weight section, when `nearPeriod`: "Your period is due soon. Water weight often rises in the days around it and passes on its own; the trend line already smooths most of it out."
  - `NextStepCard` `cycleNote`, when `todayFlow === 'heavy'` or `todaySymptoms` includes `'cramps'`: "Heavy flow or cramps today? A walk or the easier variant of each exercise counts."
  - Hydration section, when `inPeriod`: "On period days it helps to keep up with water."
- [ ] **Step 7: Run** `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 8: Commit** "Let Today and Progress take the cycle into account".

---

### Task 8: Status doc and full verification

**Files:**
- Modify: `docs/STATUS.md` (add a Cycle row under the Phase 4 / categories area: built, unit-tested, and whether it was run against a live database)

- [ ] **Step 1: Run** `npm run typecheck && npm run lint && npm test && npm run build`. Expected: all pass, build succeeds.
- [ ] **Step 2: Browser check** in sample mode: `/cycle`, `/dashboard`, `/profile`, `/today`, `/progress` at 412px. Today and Progress show no cycle lines in sample mode (Cycle isn't enabled there), which is expected.
- [ ] **Step 3: If a live Supabase project is reachable,** apply the migration and run `npm run test:rls`; log a period, a symptoms-only day, delete all; toggle Cycle off and on and confirm data survives the toggle. If not reachable, record that in STATUS.md, as the Coach row does.
- [ ] **Step 4: Commit** "Record the period tracker in STATUS.md".
