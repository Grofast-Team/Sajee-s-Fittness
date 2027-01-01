# Design: Period tracker (sub-phase 4d, "Cycle")

**Date:** 2026-12-31
**Status:** Approved for implementation
**Scope:** The Cycle category. Logging periods day by day, predicting the next
one as a range, quick symptom check-ins, a Dashboard tile, privacy controls,
and three small links into the fitness trackers that already exist (weight,
workout, water).

This is sub-phase 4d of
`docs/superpowers/specs/2026-09-18-modular-categories-design.md`. It is the
first step of a wider goal: the user wants the app to cover their whole day,
not only fitness, with every part of life as a category on the Dashboard. They
chose the period tracker as the first new category to build.

---

## Intent

The user wants to track their period inside the same app as their food,
steps, water, weight and money. That means knowing when the next one is
likely, recording how each day went, and having the fitness side of the app
take the cycle into account instead of ignoring it.

## Goals

1. **Log a period:** mark days on a month calendar, with flow per day
   (spotting, light, medium, heavy). A one-tap "Period started today" button.
2. **Predict the next period as a range** ("likely 9–13 Jan") from the user's
   own history, honest about how rough it is.
3. **Quick symptom check-in:** tap any of cramps, bloating, headache, low
   energy, mood changes, acne for a day. Optional, no typing.
4. **Dashboard tile:** "Day 14 of your cycle · next period around 9–13 Jan".
5. **Private by default:** off until switched on in Profile; only the user's
   own rows are readable (RLS); a "Delete all period data" control.
6. **Links to existing trackers** (only when both Cycle and Fitness are on):
   - Weight card: in the window just before a predicted period and its first
     days, explain that water weight often rises and passes on its own.
   - Today's workout card: on a day with heavy flow or cramps logged, offer a
     lighter option. A suggestion, never a change to the plan.
   - Hydration card: on logged period days, a short nudge toward the water
     target.

## Non-goals (this version)

- Heads-up reminder before a period (later; would use Reminders).
- "Worth checking with a doctor" notes for late, irregular or very heavy
  periods (later).
- Editing calorie or protein targets by cycle phase. The evidence for it is not
  good enough to build in, and the rest of the app does not claim more than it
  can support.
- Sending any cycle data to the AI coach. The coach's context
  (`src/lib/data/coach.ts`) must not read cycle tables.

## Anti-goals (would make it a failure even if it works)

- **Fertile-window, ovulation or "safe day" predictions.** People use these as
  contraception and calendar maths is not reliable enough. Not shown, not
  computed, not implied (no "ovulation day" marker on the calendar).
- **False confidence.** A single predicted date, or a prediction presented as
  certain after one or two cycles.
- **Cheerful wellness copy** (emoji, "You go girl!"). Same plain, specific
  voice as the rest of the app (see `phase4-visual-reference` decision recorded
  in project memory and `docs/DESIGN.md`).
- **Turning Cycle off deleting data.** Per the modular-categories invariant,
  disabling a category never touches its data. Deletion is its own explicit
  action.

## Constraints

- Next.js 16.3 (read `node_modules/next/dist/docs/` before writing routes,
  per `AGENTS.md`). Server actions in `src/lib/actions/`, data loaders in
  `src/lib/data/`, pure engines in `src/lib/engines/` (no I/O, no clock read
  inside, unit-tested).
- Styling follows the aubergine system in `src/app/globals.css` and
  `docs/DESIGN.md`. Reuse `Panel`, `Section`, `Why`, `Stat`, `Unavailable`
  from `src/components/ui.tsx`. The registry already gives Cycle the
  `droplet` icon; the Phase 4 mockup pairs Cycle with pink.
- Dates are the user's local date (`profiles.timezone`, see
  `src/lib/local-time.ts`), never the server's.
- Sample mode (no Supabase, or signed out): the page renders with a computed
  sample history and `SampleBanner`, saving disabled, as other pages do.

## Approaches considered

- **A. One row per day (chosen).** Each logged day stores its flow and
  symptoms. Periods, cycle lengths and predictions are derived from the days.
  Fits calendar tapping, keeps symptoms on the exact day, and gives the
  "heavy flow or cramps today?" check the workout link needs.
- **B. One row per period plus a day table.** Keeps the existing
  `cycle_logs` for start and end and adds daily detail. Rejected: the same
  facts in two places, and editing a day can leave them disagreeing.
- **C. One row per period only** (existing `cycle_logs` as is). Rejected:
  flow and symptoms belong to the whole period, so the per-day workout and
  water links cannot work.

The user focused on outcomes and handed the how to Claude; A is Claude's call.

## 1. Data model

New table, replacing `cycle_logs`:

```sql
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
```

- `flow` null means no bleeding that day (a symptoms-only day).
- A row with no flow and no symptoms is deleted rather than stored empty.
- RLS: the standard four-policy own-row shape used by `reminder_rules`.
- **`cycle_logs` is dropped** in the same migration. Nothing in `src/` reads
  or writes it. Update `tests/rls/harness.ts` `OWNER_TABLES` (replace
  `cycle_logs` with `cycle_days`) and any account-deletion test that counts
  user tables. *Builder: if the linked database turns out to hold rows in
  `cycle_logs`, stop and ask before dropping; converting them to day rows
  (start..end as `medium`) is the fallback.*

## 2. Pure engine: `src/lib/engines/cycle.ts`

Input: the user's day rows (date, flow, symptoms) and today's local date.
No I/O.

**Periods.** A period is a run of days with flow `light`, `medium` or
`heavy`. Spotting alone never starts a period. A single gap day (no flow, or
spotting) between two flow days does not end the period (Claude's call: it
matches how a light day mid-period is commonly skipped when logging).

**Cycle length** = days from one period's start to the next period's start.
Use the most recent completed cycles, at most 6.

**Prediction**, as a range of start dates:

| History | What is shown |
| --- | --- |
| No period logged | No prediction. "Log your last period to see when the next one is likely." |
| One period, no completed cycle | Range from start + 21 to start + 35 days, labelled "rough: based on typical cycles, not yet yours". |
| 1–2 completed cycles | Mean length ± 3 days, labelled "rough: based on N cycles". |
| 3+ completed cycles | Mean ± max(2, rounded standard deviation) days, no "rough" label. |

(Thresholds and widths are Claude's calls; keep them as named constants so
they can be tuned.) If today is past the end of the range with no period
logged, say "Your period is later than this range" plainly, with no
diagnosis.

**Implausible cycle lengths** (under 15 or over 60 days, usually a missed or
extra log) are left out of the mean and spread, but never hidden: the "Your
cycles" bars still show them, marked "not counted, may be a missed log". The
tier is decided by counted cycles only. (Claude's call.)

**Day of cycle** = days since the latest period start + 1. It keeps counting
when a period is late (day 40 is shown as day 40).

**Late period.** Once today is past the end of the predicted range with no
period logged, the range stays as it was (it is not moved forward) and the page
says "Your period is later than this range". (Claude's call.)

**Today context** used by the fitness links: `inPeriod`, `todayFlow`,
`todaySymptoms`, and `nearPeriod`. `nearPeriod` is true from 5 days before the
predicted range starts until either day 2 of a newly logged period or 2 days
after the range ends, whichever comes first. So a late period never leaves the
weight card saying "due soon" for weeks. `nearPeriod` is false when there is no
prediction. (Claude's call.)

## 3. Data loader and actions

`src/lib/data/cycle.ts`: `getCycleView()` reads the signed-in user's rows
(last ~13 months is plenty for 6 cycles plus calendar browsing), runs the
engine, and returns the view. Falls back to a computed sample history in
sample mode, flagged `isSample`.

`src/lib/actions/cycle.ts`, following the Reminders guard rule (gate the
direction that adds state, never the direction that removes it):

- `saveCycleDay(day, flow, symptoms)`: gated with
  `requireCategoryEnabled(supabase, userId, 'cycle')`. Upserts on
  `(user_id, day)`; deletes the row if both are empty. Refuses future dates.
- `clearCycleDay(day)`: ungated.
- `deleteAllCycleData()`: ungated; requires a confirm step in the UI.

## 4. The `/cycle` page

`src/app/(app)/cycle/page.tsx`, outside the `(fitness)` group (Cycle does
not require Fitness).

```
Cycle
┌────────────────────────────────────┐   accent surface
│ Day 14 of your cycle               │
│ Next period likely 9–13 Jan        │
│ rough: based on 2 cycles           │
│ [ Period started today ]           │
└────────────────────────────────────┘
‹  December 2026  ›
 M  T  W  T  F  S  S
 …  ●  ●  ◐  ·  …        ● flow   ◐ light   · symptoms only
                         predicted range shown as a soft band
Tap a day →  Flow: none · spotting · light · medium · heavy
             Symptoms: cramps  bloating  headache  low energy  mood  acne
Your cycles   (last 6, as simple bars of length, with the average)
Privacy       Only you can see this.  [ Delete all period data ]
```

- The day editor is a panel below the calendar (not a modal), defaulting to
  today. Future days cannot be selected.
- Flow and symptom controls are 44px pill buttons.
- Exact layout, colours within the design system, and the calendar component
  are left to the builder.

## 5. Profile and Dashboard

- `src/app/(app)/profile/page.tsx`: `hasPage` includes `'cycle'`, so Cycle
  gets a real `ProfileToggle` instead of `Unavailable`.
- `src/app/(app)/dashboard/page.tsx`: when `cycle` is enabled, summary is
  "Day N of your cycle · next period around 9–13 Jan", or "Log your last
  period to start" with no history.

## 6. Links on the Today screen

All three render only when `cycle` is enabled (Today is already inside the
Fitness group, so Fitness is on). They read the engine's today context;
`getDayView()` itself is not changed. A small `getCycleToday()` loader
returns null when Cycle is off.

- **Weight card**, when `nearPeriod`: one sentence under the trend message,
  e.g. "Your period is due soon. Water weight often rises in the days around
  it and passes on its own; the trend line already smooths most of it out."
- **Workout card** (`NextStepCard`), when today's flow is `heavy` or
  `cramps` is logged: "Heavy flow or cramps today? A walk or the easier
  variant of each exercise counts." The plan, session and adherence logic are
  not touched.
- **Hydration card**, when today is a period day: "On period days it helps to
  keep up with water." No change to the target.

Final wording is the builder's, within the plain voice above.

### 6a. Existing cycle hooks on the Progress page

Two inputs already exist and are hard-coded off. The user approved "the weight
chart explains a water-weight bump instead of treating it as a gain", and these
are where that explanation already lives:

- `detectPlateau` (`src/lib/engines/adaptation.ts:249-250, 344`), called from
  `src/app/(app)/(fitness)/progress/page.tsx:53-54` with
  `cycleTracked: false, inLutealPhase: false`.
- `explainShortTermChange`'s `FluctuationContext.menstrualPhase`
  (`src/lib/engines/trend.ts:218, 242`), called on the same page with no
  context.

Wire both from the cycle engine when Cycle is enabled: `cycleTracked` = at
least one period logged; the phase input = `nearPeriod || inPeriod`. **Rename
`inLutealPhase` to `nearPeriod`** in `adaptation.ts`, its tests and its
caller. "Luteal phase" means the time after ovulation, and the anti-goals
forbid computing or implying ovulation. The user-facing copy in
`adaptation.ts:344` that says "the part of your cycle where water retention
commonly masks fat loss" stays acceptable, but must not mention ovulation or
luteal. When Cycle is off, both stay false exactly as today.

## Testing

- Engine: unit tests for period detection (spotting-only, single gap day,
  two-day gap splitting periods), cycle lengths, each prediction tier, the
  "later than this range" case, `nearPeriod` boundaries, and local-date
  handling at a timezone edge.
- Actions: future-date refusal, empty-row deletion, the guard refusing
  `saveCycleDay` when Cycle is off while `clearCycleDay` and
  `deleteAllCycleData` still work.
- RLS: `cycle_days` in the isolation sweep.
- Coach: a test that `getCoachContext()` output contains no cycle data.

## Left to the builder

- Calendar component implementation and exact visuals.
- Final copy wording, within the stated voice and anti-goals.
- Sample history contents.
- File and component names beyond those stated.

## Claude's calls (user to check)

- Approach A (one row per day), and dropping the unused `cycle_logs` table.
- Spotting does not start a period; one gap day does not end one.
- Prediction tiers and widths in §2.
- Cycles under 15 or over 60 days are shown but not counted in predictions.
- A late period keeps its original range; "due soon" stops 2 days after it.
- Progress page's existing cycle inputs are wired in, and `inLutealPhase` is
  renamed `nearPeriod` (§6a).
- No cycle data reaches the AI coach.
- Sample mode shows a sample history rather than an empty page.
