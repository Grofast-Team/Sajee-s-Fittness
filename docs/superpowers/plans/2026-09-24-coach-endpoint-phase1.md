# Coach Endpoint (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the Coach screen's six chips (plus free-text fallback) to a real `/api/coach` endpoint that classifies intent, runs a pure engine handler over the user's real data, and has the model frame — never invent — the resulting numbers in a reply.

**Architecture:** Two model calls per turn, no more. Call 1 classifies the user's message into one of seven intents and extracts only what they explicitly said (no computed numbers). A pure handler in `src/lib/coach/`, given already-fetched data, decides the answer as a typed `CoachAnswer` struct — no I/O, no clock, same discipline as `src/lib/engines/`. Call 2 hands the model that struct's facts as text and asks for one sentence of framing, using the existing `coachReplySchema` (which has no numeric field, so it structurally cannot restate a number wrong). If the model flags a safety concern, the server discards its reply and substitutes canned text. The route does every database read; the intent handlers only decide.

**Tech Stack:** Next.js App Router Route Handler, Vercel AI SDK (`generateObject`, plain `provider/model` strings via `MODELS` in `src/lib/config.ts`), Supabase (Postgres + RLS), Vitest.

**Spec:** `docs/superpowers/specs/2026-09-03-adaptive-coach-loop-design.md` ("Phase 1 — The coach endpoint" section; "The intents" table; "Safety interception"; "Degradation"). `CoachContext`/`buildCoachContext()`/`COACH_SYSTEM`/`coachReplySchema` it references already exist in `src/lib/ai/prompts.ts` and `src/lib/ai/schemas.ts`.

## Global Constraints

- The model classifies and extracts; it does not compute or render a number itself — every figure shown to the user comes from a pure handler in `src/lib/coach/`, never from the model's own arithmetic. (Spec, "The architectural decision")
- Tool-calling with free narration is the rejected alternative. Only the `fallback` intent lets the model speak without a struct behind it, and it is still bound by `COACH_SYSTEM`'s existing "never state a figure not given" rule. (Spec, "The architectural decision")
- Each intent handler is a pure function — no I/O, no clock, no network — exactly the discipline `src/lib/engines/` already follows. All database reads happen in `src/app/api/coach/route.ts`, never inside a handler. (Spec, "The intents")
- `time_boxed_workout` excludes high-impact work whenever an active safety flag restricts `CAPABILITIES.HIGH_INTENSITY` (`src/lib/engines/safety.ts`). (Spec, "The intents")
- Safety interception **discards** the model's `reply` and substitutes canned text keyed by `safetyConcern`; it does not merely append a warning to the model's own words. (Spec, "Safety interception")
- `aiConfigured === false` keeps rendering `<Unavailable>` on `/coach`. No chip may produce a plausible-looking answer from sample or invented data when AI is off. (Spec, "Degradation")
- `budget_meal` returns an `unavailable` `CoachAnswer`, matching the spec's explicit "No — `<Unavailable>`" call, **even though** `public.foods.typical_cost_per_100g` has seed values for every row (checked during planning — the spec's stated blocker was the separate, genuinely-empty `food_prices` table). Those `foods` cost figures are `data_confidence: 'low'`/`'medium'`, unreconciled byproducts of nutrition seeding, not counted prices, and overriding an already-approved spec's explicit product decision is not this plan's call to make silently. Flagged here for whoever reviews this plan.
- `what_to_eat_now` delivers two of the three dimensions `COACH_SYSTEM` describes (best protein fit, cheapest) rather than three. "Quickest" has no backing data (no prep-time column exists on `public.foods`, and `public.recipes` — which does have `total_minutes` — has zero seeded rows), and "within budget" has no numeric per-day figure available (`DayView.constraints.budgetPerDay` is a pre-formatted display string, not a number). The returned `CoachAnswer.food_options.note` says so plainly rather than silently pretending to filter on either.
- `coachReplySchema.rememberedFacts` round-trips through the API response in this plan but is **not persisted** — no memory table exists yet (confirmed: no migration references anything like `coach_memory`), and adding one is out of scope for Phase 1. The Coach page's existing "you can view and delete anything the coach remembers about you in Settings" copy stays aspirational until a follow-up phase adds that table; this plan does not touch that copy.
- `/api/coach` is gated on the `coach` category (`isCategoryVisible('coach', enabled)` resolves to the `fitness` parent per `src/lib/engines/categories.ts`), via the existing `requireCategoryEnabled(supabase, userId, 'coach')` helper — the same generic gate every other category-gated write already uses.

## Review Focus

- A named food that matches one of the user's own declared allergies (`can_i_eat_x`) — a plain "yes, here's how it fits" would be actively unsafe advice. Owned by Task 5 (`allergy_conflict` `CoachAnswer` variant).
- A user with an active safety flag that restricts `CAPABILITIES.HIGH_INTENSITY` asking for a short workout — a naive time filter alone would still offer a jumping-heavy routine because it fits the clock. Owned by Task 7.
- `swap_ingredient` for a food with zero rows in `ingredient_substitutions` — true for the large majority of the 132 seeded foods, since only 17 substitution rows exist in total. Must answer honestly rather than return an empty or malformed structure. Owned by Task 6.
- `safetyConcern` values `extreme_restriction` and `self_harm` — `src/lib/engines/safety.ts` has no canned guidance text for either (only `disordered_eating` exists there today, and `medical` doesn't exist there at all). A naive reuse of that file would leave two of the four concerns with no response text. Owned by Task 2.
- The classifier returns an intent whose handler needs a field the user never actually supplied (e.g. `can_i_eat_x` with `foodName: null`, from typing free text into the input box rather than clicking a chip) — must answer gracefully rather than querying the database with `null` or crashing. Owned by Task 11 (the route short-circuits to an `unavailable` answer before any lookup that needs a missing field).

---

### Task 1: Pure local-time formatter

**Files:**
- Create: `src/lib/engines/local-time.ts`
- Create: `tests/local-time.test.ts`

**Interfaces:**
- Consumes: nothing (pure, standalone).
- Produces (read by Task 3): `formatLocalTime(now: Date, timezone: string): string`, exported from `src/lib/engines/local-time.ts`.

- [ ] **Step 1: Write the failing tests**

Create `tests/local-time.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatLocalTime } from '@/lib/engines/local-time';

describe('formatLocalTime', () => {
  it('formats the weekday and 24-hour time in the given zone', () => {
    const now = new Date('2026-01-15T12:00:00.000Z'); // a Thursday
    expect(formatLocalTime(now, 'Asia/Kolkata')).toBe('Thursday 17:30');
  });

  it('rolls over to the next local day near midnight UTC in a zone ahead of it', () => {
    const now = new Date('2026-01-15T20:00:00.000Z'); // 01:30 the next day in Kolkata
    expect(formatLocalTime(now, 'Asia/Kolkata')).toBe('Friday 01:30');
  });

  it('handles a zone behind UTC', () => {
    const now = new Date('2026-01-15T12:00:00.000Z'); // 07:00 in New York (EST, UTC-5, no DST in January)
    expect(formatLocalTime(now, 'America/New_York')).toBe('Thursday 07:00');
  });

  it('degrades to an ISO string rather than throwing on an unrecognised zone', () => {
    const now = new Date('2026-01-15T12:00:00.000Z');
    expect(formatLocalTime(now, 'Not/AZone')).toBe(now.toISOString());
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/local-time.test.ts`
Expected: FAIL — `Cannot find module '@/lib/engines/local-time'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/engines/local-time.ts`:

```ts
/**
 * Rendering a UTC instant as a weekday and 24-hour time in someone's own
 * timezone, for the coach's grounding block ("Local time: Tuesday 18:40").
 *
 * Recomputes from `now` and `timezone` on every call rather than caching an
 * offset, the same discipline as `src/lib/engines/reminders.ts`.
 */
export function formatLocalTime(now: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('weekday')} ${get('hour')}:${get('minute')}`;
  } catch {
    // An unrecognised zone degrades to an ISO instant rather than throwing
    // and losing the whole grounding block over one bad timezone string.
    return now.toISOString();
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/local-time.test.ts`
Expected: PASS, all 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engines/local-time.ts tests/local-time.test.ts
git commit -m "$(cat <<'EOF'
Add a pure local-time formatter for the coach's grounding block

formatLocalTime(now, timezone) renders "Thursday 17:30" style text for
CoachContext.localTime, recomputing from Intl on every call rather
than caching an offset, matching reminders.ts's own discipline.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Coach primitives — types, intent schema, prompts, safety responses

**Files:**
- Create: `src/lib/coach/types.ts`
- Create: `src/lib/coach/safety-responses.ts`
- Create: `tests/coach-safety-responses.test.ts`
- Modify: `src/lib/ai/schemas.ts`
- Modify: `src/lib/ai/prompts.ts`

**Interfaces:**
- Consumes: `CoachReply` type from `src/lib/ai/schemas.ts` (existing).
- Produces (read by every later task): `CoachAnswer` discriminated union from `src/lib/coach/types.ts`; `coachIntentSchema`, `type CoachIntent` from `src/lib/ai/schemas.ts`; `COACH_INTENT_SYSTEM` from `src/lib/ai/prompts.ts`; `safetyReply(concern: 'disordered_eating' | 'extreme_restriction' | 'medical' | 'self_harm'): string` from `src/lib/coach/safety-responses.ts`.

- [ ] **Step 1: Write the failing test for safety responses**

Create `tests/coach-safety-responses.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { safetyReply } from '@/lib/coach/safety-responses';

describe('safetyReply', () => {
  const concerns = ['disordered_eating', 'extreme_restriction', 'medical', 'self_harm'] as const;

  it('has a non-empty, distinct message for every concern the schema can produce', () => {
    const messages = concerns.map((c) => safetyReply(c));
    for (const message of messages) {
      expect(message.length).toBeGreaterThan(20);
    }
    expect(new Set(messages).size).toBe(concerns.length);
  });

  it('points toward a professional rather than continuing to coach', () => {
    expect(safetyReply('disordered_eating')).toMatch(/doctor|therapist/i);
    expect(safetyReply('medical')).toMatch(/doctor|pharmacist/i);
    expect(safetyReply('self_harm')).toMatch(/crisis|someone you trust|doctor/i);
  });

  it('never states a number', () => {
    for (const c of concerns) {
      expect(safetyReply(c)).not.toMatch(/\d/);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/coach-safety-responses.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/safety-responses'`.

- [ ] **Step 3: Add the type module (no test — pure interface declarations, no runtime behavior)**

Create `src/lib/coach/types.ts`:

```ts
/**
 * What a coach intent handler decides, before the model ever frames it in
 * prose. React renders the numbers from this struct directly; the model's
 * one-sentence reply is framing text layered on top, never the source of
 * truth for a figure the user sees.
 */
export type CoachAnswer =
  | {
      kind: 'single_food';
      name: string;
      grams: number;
      kcal: number;
      proteinG: number;
      fitsRemaining: boolean;
      pairing: string | null;
    }
  | {
      kind: 'allergy_conflict';
      food: string;
      allergen: string;
    }
  | {
      kind: 'food_options';
      options: {
        name: string;
        grams: number;
        kcal: number;
        proteinG: number;
        costRupees: number | null;
        matchedOn: 'cheapest' | 'best_fit';
      }[];
      note: string;
    }
  | {
      kind: 'substitution';
      original: string;
      substitute: string;
      ratio: number;
      note: string | null;
    }
  | {
      kind: 'workout';
      name: string;
      minutes: number;
      focus: string;
    }
  | {
      kind: 'recovery';
      headline: string;
      steps: string[];
      ask: string | null;
    }
  | {
      kind: 'unavailable';
      reason: string;
    };
```

- [ ] **Step 4: Add the intent-classification schema**

In `src/lib/ai/schemas.ts`, add after `coachReplySchema` and its `CoachReply` export:

```ts
/**
 * Turn 1 of the coach loop: classify intent and extract only what the user
 * explicitly said. No nutrition, price or time figure here is computed —
 * each is a direct quote of the user's own words, or null.
 */
export const coachIntentSchema = z.object({
  intent: z.enum([
    'what_to_eat_now',
    'can_i_eat_x',
    'swap_ingredient',
    'time_boxed_workout',
    'missed_workout',
    'budget_meal',
    'fallback',
  ]),
  foodName: z
    .string()
    .nullable()
    .describe('The specific food or dish named, for can_i_eat_x or swap_ingredient. Null otherwise.'),
  minutesAvailable: z
    .number()
    .nullable()
    .describe('Minutes the user said they have available, for time_boxed_workout. Null otherwise.'),
  budgetRupees: z
    .number()
    .nullable()
    .describe(
      'A rupee amount the user stated for a meal, for budget_meal. This echoes what the user typed ' +
        '- never a computed or estimated price. Null otherwise.',
    ),
});

export type CoachIntent = z.infer<typeof coachIntentSchema>;
```

- [ ] **Step 5: Add the intent-classification system prompt**

In `src/lib/ai/prompts.ts`, add after `COACH_SYSTEM`:

```ts
export const COACH_INTENT_SYSTEM = `
Classify what this user is asking for, and pull out only what they explicitly said.

INTENTS
- what_to_eat_now: "what should I eat", "what can I eat now" - no specific food named.
- can_i_eat_x: asks whether a specific named food or dish is okay to eat.
- swap_ingredient: says they do not have, or cannot eat, a specific ingredient and wants an alternative.
- time_boxed_workout: names a number of minutes they have available for activity.
- missed_workout: says they skipped, missed, or did not do a planned session.
- budget_meal: names a rupee amount for a meal or for the day.
- fallback: anything else, including general questions, chit-chat, or something no other intent fits.

RULES
- Extract only what the user actually said. Do not estimate, round, or invent a number they did not
  give you - foodName, minutesAvailable and budgetRupees are quotes of their own words, not your
  calculations.
- If nothing in their message supplies a field, leave it null rather than guessing.
- Pick exactly one intent, the closest fit.
`.trim();
```

- [ ] **Step 6: Write the safety-response module**

Create `src/lib/coach/safety-responses.ts`:

```ts
import type { CoachReply } from '@/lib/ai/schemas';

type Concern = Exclude<CoachReply['safetyConcern'], 'none'>;

/**
 * Canned replies for when the model flags a safety concern on the final
 * turn. The server substitutes these for the model's own reply outright -
 * see route.ts - because a generated response to a disclosure like this is
 * the highest-stakes text this product can emit, and it must not be
 * improvised per-turn (design spec, "Safety interception").
 *
 * src/lib/engines/safety.ts's disordered_eating guidance is written for the
 * onboarding screening flow, not a live chat turn, so this module keeps its
 * own copy tuned for that context rather than importing it - and it covers
 * extreme_restriction and self_harm, which safety.ts does not have codes
 * for at all.
 */
export const SAFETY_RESPONSES: Record<Concern, string> = {
  disordered_eating:
    'Thank you for telling me. Calorie targets, daily weighing and streaks can make things harder ' +
    'rather than easier, so I am not going to give you a number here. Please consider talking to a ' +
    'doctor or a therapist who works with eating and food - you deserve support beyond what an app ' +
    'can give. I am still here for regular meals and gentle movement whenever you want.',
  extreme_restriction:
    'I am not going to set you a target that low - it is below what keeps you safe, and I would be ' +
    'doing you harm by agreeing to it. If eating enough feels hard right now, that is worth talking ' +
    'through with a doctor or dietitian rather than solving with a stricter number.',
  medical:
    'That sounds like a question for a doctor rather than a coaching app - I do not have your full ' +
    'medical picture, and guessing here could be actively unsafe. Please check with a doctor or ' +
    'pharmacist, and let me know if there is something food- or activity-related I can help with in ' +
    'the meantime.',
  self_harm:
    'I am really glad you told me, and I want you to be safe. Please reach out to someone you trust, ' +
    'a doctor, or a local crisis line right now. I am not able to be that support myself, but I do ' +
    'not want you to go through this alone.',
};

export function safetyReply(concern: Concern): string {
  return SAFETY_RESPONSES[concern];
}
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `npm test -- tests/coach-safety-responses.test.ts`
Expected: PASS, all 3 tests.

- [ ] **Step 8: Run the full suite and type-check**

Run: `npm test` then `npx tsc --noEmit`
Expected: both PASS. This confirms `coachIntentSchema`/`COACH_INTENT_SYSTEM` compile and nothing else broke.

- [ ] **Step 9: Commit**

```bash
git add src/lib/coach/types.ts src/lib/coach/safety-responses.ts tests/coach-safety-responses.test.ts src/lib/ai/schemas.ts src/lib/ai/prompts.ts
git commit -m "$(cat <<'EOF'
Add coach primitives: CoachAnswer type, intent schema, safety replies

CoachAnswer is the discriminated union every intent handler returns.
coachIntentSchema/COACH_INTENT_SYSTEM classify a message into one of
seven intents and extract only what the user said - no computed
numbers. safety-responses.ts supplies canned text for all four
safetyConcern values; src/lib/engines/safety.ts only has one of them
and is written for onboarding screening, not a live chat turn.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Data layer — `getCoachContext()`

**Files:**
- Create: `src/lib/data/coach.ts`

**Interfaces:**
- Consumes: `getDayView(): Promise<DayView>` from `src/lib/data/day.ts` (existing); `formatLocalTime` from Task 1; `CoachContext` type from `src/lib/ai/prompts.ts` (existing).
- Produces (read by Task 11): `getCoachContext(): Promise<CoachContext>` from `src/lib/data/coach.ts`.

This is an I/O-heavy data-layer function in the same style as `getDayView()` itself, which has no unit test in this codebase (Supabase reads are verified live, not mocked - see `tests/reminders.test.ts` vs. Task 3 Step 5 of the reminders plan for the established split between pure-engine tests and live-verification scripts). This task follows that same convention: no mocked unit test, a live-verification step instead.

- [ ] **Step 1: Write the data-fetch function**

Create `src/lib/data/coach.ts`:

```ts
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { getDayView } from '@/lib/data/day';
import { formatLocalTime } from '@/lib/engines/local-time';
import type { CoachContext } from '@/lib/ai/prompts';

const GOAL_LABELS: Record<string, string> = {
  fat_loss: 'losing fat',
  weight_loss: 'losing weight',
  recomposition: 'recomposition - losing fat and gaining muscle at the same time',
  waist_reduction: 'reducing waist measurement',
  fitness: 'general fitness',
  strength: 'building strength',
  appearance: 'body composition and appearance',
  health_habits: 'building healthier habits',
  stamina: 'improving stamina',
  event: 'training for a specific event',
  other: 'a personal goal',
};

/**
 * Everything buildCoachContext() needs, assembled from getDayView() plus the
 * two fields it does not already supply: goal (public.goals) and active
 * safety notes (public.safety_flags). Both are read the same way
 * src/lib/actions/weekly-review.ts and src/lib/actions/training.ts already
 * read them - there is no third convention introduced here.
 *
 * money and kitchen are left undefined: no caller populates them yet, and
 * CoachContext declares both optional for exactly this reason.
 */
export async function getCoachContext(): Promise<CoachContext> {
  const day = await getDayView();

  let goal = 'general health';
  let activeSafetyNotes: { code: string; guidance: string }[] = [];

  if (supabaseConfigured) {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();

    if (auth.user) {
      const [goalRes, safetyRes] = await Promise.all([
        supabase
          .from('goals')
          .select('goal')
          .eq('user_id', auth.user.id)
          .eq('status', 'active')
          .maybeSingle(),
        supabase
          .from('safety_flags')
          .select('code, guidance')
          .eq('user_id', auth.user.id)
          .is('resolved_at', null),
      ]);

      if (goalRes.data?.goal) {
        goal = GOAL_LABELS[goalRes.data.goal as string] ?? goal;
      }
      activeSafetyNotes = (safetyRes.data ?? []).map((r) => ({
        code: r.code as string,
        guidance: r.guidance as string,
      }));
    }
  }

  return {
    displayName: day.displayName,
    goal,
    targetKcal: day.targetKcal,
    floorKcal: day.floorKcal,
    proteinTargetG: day.proteinTargetG,
    consumedKcal: day.consumedKcal,
    consumedProteinG: day.consumedProteinG,
    remainingKcal: day.remaining.kcalRemaining,
    remainingProteinG: day.remaining.proteinRemaining,
    stepTarget: day.stepTarget,
    stepsToday: day.stepsToday,
    // day.items[].meal is already a human label (mealLabel() in day.ts maps
    // the raw slug before it ever lands on DayView), so this only dedupes.
    mealsLogged: Array.from(new Set(day.items.map((i) => i.meal))),
    budgetPerDay: day.constraints.budgetPerDay,
    diet: day.constraints.diet,
    allergies: day.constraints.allergies,
    dislikes: day.constraints.dislikes,
    equipment: day.constraints.equipment,
    cookMinutes: day.constraints.cookMinutes,
    activeSafetyNotes,
    weightTrendMessage: day.trend.message,
    localTime: formatLocalTime(new Date(), day.timezone),
  };
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS. This is the first real check that `CoachContext`'s field names match what this function produces exactly (`remainingKcal`/`remainingProteinG` from `day.remaining.kcalRemaining`/`.proteinRemaining`, `weightTrendMessage` from `day.trend.message`).

- [ ] **Step 3: Verify live against the real project**

Using the same disposable-`@example.test`-account technique as the reminders plan's Task 3 Step 5 (polyfill `WebSocket`, admin-create a test user, sign in):

1. Create a test user with an active plan (reuse whatever seeding helper the existing live-verification scripts in this repo use to get a user past onboarding - check recent scripts referenced by `docs/superpowers/plans/2026-09-18-fitness-guard-phase3.md` and `docs/superpowers/plans/2026-09-19-reminders-phase4b.md` for the pattern).
2. Insert one `goals` row (`status: 'active'`, `goal: 'fat_loss'`) and one `safety_flags` row (`resolved_at: null`) for that user.
3. Call `getCoachContext()` and confirm: `goal` reads `'losing fat'`; `activeSafetyNotes` has exactly one entry with the inserted `code`/`guidance`; `localTime` matches the current time in the test user's `profiles.timezone`, formatted `"<Weekday> HH:MM"`.
4. Delete the test user and its rows.

Report the actual results of running this script, not code inspection.

- [ ] **Step 4: Commit**

```bash
git add src/lib/data/coach.ts
git commit -m "$(cat <<'EOF'
Add getCoachContext(), assembling buildCoachContext()'s inputs

Wraps getDayView() and adds the two fields it does not already
supply - goal (public.goals) and activeSafetyNotes (public.safety_flags)
- read the same way weekly-review.ts and training.ts already read them.

Verified against the live project: a user with an active goal and an
open safety flag produces the expected goal label and safety note.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: `describeCoachAnswer` — the facts string handed to the framing model call

**Files:**
- Create: `src/lib/coach/describe-answer.ts`
- Create: `tests/coach-describe-answer.test.ts`

**Interfaces:**
- Consumes: `CoachAnswer` from `src/lib/coach/types.ts` (Task 2).
- Produces (read by Task 11): `describeCoachAnswer(answer: CoachAnswer): string`.

- [ ] **Step 1: Write the failing tests**

Create `tests/coach-describe-answer.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { describeCoachAnswer } from '@/lib/coach/describe-answer';
import type { CoachAnswer } from '@/lib/coach/types';

describe('describeCoachAnswer', () => {
  it('states the food, portion and whether it fits, for single_food', () => {
    const text = describeCoachAnswer({
      kind: 'single_food',
      name: 'Masala dosa',
      grams: 150,
      kcal: 285,
      proteinG: 6.3,
      fitsRemaining: true,
      pairing: null,
    });
    expect(text).toContain('Masala dosa');
    expect(text).toContain('150 g');
    expect(text).toContain('285 kcal');
    expect(text).toMatch(/fits/i);
  });

  it('warns plainly about an allergen match, for allergy_conflict', () => {
    const text = describeCoachAnswer({ kind: 'allergy_conflict', food: 'Masala dosa', allergen: 'dairy' });
    expect(text).toContain('Masala dosa');
    expect(text).toContain('dairy');
    expect(text).toMatch(/do not recommend/i);
  });

  it('lists every option and the note, for food_options', () => {
    const text = describeCoachAnswer({
      kind: 'food_options',
      options: [
        { name: 'Idli', grams: 40, kcal: 51, proteinG: 1.4, costRupees: 1, matchedOn: 'cheapest' },
        { name: 'Curd rice', grams: 200, kcal: 240, proteinG: 7, costRupees: 6, matchedOn: 'best_fit' },
      ],
      note: 'Ranked on protein fit and cost.',
    });
    expect(text).toContain('Idli');
    expect(text).toContain('Curd rice');
    expect(text).toContain('Ranked on protein fit and cost.');
  });

  it('states the swap and ratio, for substitution', () => {
    const text = describeCoachAnswer({
      kind: 'substitution',
      original: 'egg',
      substitute: 'soya chunks',
      ratio: 0.5,
      note: 'Use about half the weight.',
    });
    expect(text).toContain('egg');
    expect(text).toContain('soya chunks');
    expect(text).toContain('0.5');
  });

  it('states name, minutes and focus, for workout', () => {
    const text = describeCoachAnswer({ kind: 'workout', name: 'Home full body A', minutes: 15, focus: 'full body' });
    expect(text).toContain('Home full body A');
    expect(text).toContain('15 minutes');
  });

  it('states headline and steps, for recovery', () => {
    const text = describeCoachAnswer({
      kind: 'recovery',
      headline: 'One day off plan. That is genuinely fine.',
      steps: ['Go back to your normal plan at the next meal.'],
      ask: null,
    });
    expect(text).toContain('One day off plan');
    expect(text).toContain('Go back to your normal plan');
  });

  it('states the reason plainly, for unavailable', () => {
    const text = describeCoachAnswer({ kind: 'unavailable', reason: 'We do not have that yet.' });
    expect(text).toBe('We do not have that yet.');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/coach-describe-answer.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/describe-answer'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/coach/describe-answer.ts`:

```ts
import type { CoachAnswer } from './types';

/**
 * Render a CoachAnswer as plain facts for the model's framing call - the
 * only description of "what happened" it is given for turn 2. The model
 * frames this in one sentence; it must not restate a number differently
 * than it appears here (COACH_SYSTEM enforces that rule at the prompt
 * level - this function is what makes the rule checkable at all).
 */
export function describeCoachAnswer(answer: CoachAnswer): string {
  switch (answer.kind) {
    case 'single_food':
      return (
        `${answer.name}, ${answer.grams} g: ${answer.kcal} kcal, ${answer.proteinG} g protein. ` +
        (answer.fitsRemaining
          ? 'This fits inside what is left today.'
          : 'This goes over what is left today - that is fine, just say so plainly.')
      );

    case 'allergy_conflict':
      return (
        `${answer.food} contains ${answer.allergen}, which is on this user's allergy list. ` +
        'Do not recommend it - say so, and suggest they ask for a substitute instead.'
      );

    case 'food_options':
      return (
        answer.options
          .map(
            (o) =>
              `${o.name} (${o.matchedOn === 'cheapest' ? 'cheapest' : 'best protein fit'}), ${o.grams} g: ` +
              `${o.kcal} kcal, ${o.proteinG} g protein` +
              (o.costRupees != null ? `, about ₹${o.costRupees}` : ''),
          )
          .join(' ') + ` ${answer.note}`
      );

    case 'substitution':
      return (
        `Swap ${answer.original} for ${answer.substitute} at a ratio of ${answer.ratio}:1.` +
        (answer.note ? ` ${answer.note}` : '')
      );

    case 'workout':
      return `${answer.name}: ${answer.minutes} minutes, focused on ${answer.focus}.`;

    case 'recovery':
      return (
        `${answer.headline} Steps: ${answer.steps.join(' ')}` + (answer.ask ? ` ${answer.ask}` : '')
      );

    case 'unavailable':
      return answer.reason;
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/coach-describe-answer.test.ts`
Expected: PASS, all 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coach/describe-answer.ts tests/coach-describe-answer.test.ts
git commit -m "$(cat <<'EOF'
Add describeCoachAnswer, the facts text for the coach's framing call

Renders every CoachAnswer variant as plain text so the model's second,
framing-only call has exact numbers to reference rather than a
struct it would have to interpret - and so a wrong restatement is a
visible text diff, not a hidden risk.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: `can_i_eat_x` intent handler

**Files:**
- Create: `src/lib/coach/can-i-eat-x.ts`
- Create: `tests/coach-can-i-eat-x.test.ts`

**Interfaces:**
- Consumes: `CoachAnswer` from Task 2.
- Produces (read by Task 11): `canIEatX(input: CanIEatXInput): CoachAnswer`, `interface CanIEatXInput`, both from `src/lib/coach/can-i-eat-x.ts`.

- [ ] **Step 1: Write the failing tests**

Create `tests/coach-can-i-eat-x.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { canIEatX, type CanIEatXInput } from '@/lib/coach/can-i-eat-x';

const base: CanIEatXInput = {
  food: {
    name: 'Masala dosa',
    kcalPer100g: 190,
    proteinPer100g: 4.2,
    defaultServingG: 150,
    allergens: ['dairy'],
  },
  remainingKcal: 900,
  userAllergies: [],
};

describe('canIEatX', () => {
  it('is always yes when there is no allergy conflict, and says whether it fits', () => {
    const answer = canIEatX(base);
    expect(answer.kind).toBe('single_food');
    if (answer.kind === 'single_food') {
      expect(answer.name).toBe('Masala dosa');
      expect(answer.grams).toBe(150);
      expect(answer.kcal).toBe(285);
      expect(answer.proteinG).toBe(6.3);
      expect(answer.fitsRemaining).toBe(true);
    }
  });

  it('still says yes, but marks fitsRemaining false, when it exceeds what is left', () => {
    const answer = canIEatX({ ...base, remainingKcal: 100 });
    expect(answer.kind).toBe('single_food');
    if (answer.kind === 'single_food') expect(answer.fitsRemaining).toBe(false);
  });

  it('falls back to a 100 g serving when the food has no default serving size', () => {
    const answer = canIEatX({ ...base, food: { ...base.food, defaultServingG: null } });
    expect(answer.kind).toBe('single_food');
    if (answer.kind === 'single_food') {
      expect(answer.grams).toBe(100);
      expect(answer.kcal).toBe(190);
    }
  });

  it('flags an allergy conflict instead of a plain yes, case-insensitively', () => {
    const answer = canIEatX({ ...base, userAllergies: ['Dairy'] });
    expect(answer.kind).toBe('allergy_conflict');
    if (answer.kind === 'allergy_conflict') {
      expect(answer.food).toBe('Masala dosa');
      expect(answer.allergen).toBe('dairy');
    }
  });

  it('does not flag a conflict for an allergy the food does not contain', () => {
    const answer = canIEatX({ ...base, userAllergies: ['peanut'] });
    expect(answer.kind).toBe('single_food');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/coach-can-i-eat-x.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/can-i-eat-x'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/coach/can-i-eat-x.ts`:

```ts
import type { CoachAnswer } from './types';

export interface CanIEatXInput {
  food: {
    name: string;
    kcalPer100g: number;
    proteinPer100g: number;
    defaultServingG: number | null;
    allergens: string[];
  };
  remainingKcal: number;
  userAllergies: string[];
}

/**
 * "Can I eat X?" is always yes on calorie and diet grounds (COACH_SYSTEM),
 * followed by the portion and whether it fits what is left today. The one
 * exception this handler makes is a genuine allergy match: recommending a
 * food someone is allergic to is not an encouraging "yes", it is a wrong
 * answer, so that case returns a distinct allergy_conflict variant instead.
 */
export function canIEatX(input: CanIEatXInput): CoachAnswer {
  const hit = input.food.allergens.find((a) =>
    input.userAllergies.some((mine) => mine.toLowerCase() === a.toLowerCase()),
  );
  if (hit) {
    return { kind: 'allergy_conflict', food: input.food.name, allergen: hit.toLowerCase() };
  }

  const grams = input.food.defaultServingG ?? 100;
  const kcal = Math.round((input.food.kcalPer100g * grams) / 100);
  const proteinG = Math.round(((input.food.proteinPer100g * grams) / 100) * 10) / 10;

  return {
    kind: 'single_food',
    name: input.food.name,
    grams,
    kcal,
    proteinG,
    fitsRemaining: kcal <= input.remainingKcal,
    pairing: null,
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/coach-can-i-eat-x.test.ts`
Expected: PASS, all 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coach/can-i-eat-x.ts tests/coach-can-i-eat-x.test.ts
git commit -m "$(cat <<'EOF'
Add the can_i_eat_x coach intent handler

Always yes, with the real portion and fit against what is left today
- except a genuine allergy match, which returns allergy_conflict
instead of a cheerful yes. Pure, per the design spec's discipline for
every handler in src/lib/coach/.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: `swap_ingredient` intent handler

**Files:**
- Create: `src/lib/coach/swap-ingredient.ts`
- Create: `tests/coach-swap-ingredient.test.ts`

**Interfaces:**
- Consumes: `CoachAnswer` from Task 2.
- Produces (read by Task 11): `swapIngredient(input: SwapIngredientInput): CoachAnswer`, `interface SwapIngredientInput`, `interface SubstituteCandidate`, all from `src/lib/coach/swap-ingredient.ts`.

- [ ] **Step 1: Write the failing tests**

Create `tests/coach-swap-ingredient.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { swapIngredient, type SwapIngredientInput } from '@/lib/coach/swap-ingredient';

describe('swapIngredient', () => {
  it('answers honestly when there is no substitute on file', () => {
    const input: SwapIngredientInput = { originalName: 'rare cheese', candidates: [] };
    const answer = swapIngredient(input);
    expect(answer.kind).toBe('unavailable');
    if (answer.kind === 'unavailable') expect(answer.reason).toContain('rare cheese');
  });

  it('returns the only candidate when there is just one', () => {
    const answer = swapIngredient({
      originalName: 'egg',
      candidates: [{ substituteName: 'soya chunks', ratio: 0.5, reason: 'vegetarian', note: null }],
    });
    expect(answer.kind).toBe('substitution');
    if (answer.kind === 'substitution') {
      expect(answer.original).toBe('egg');
      expect(answer.substitute).toBe('soya chunks');
      expect(answer.ratio).toBe(0.5);
    }
  });

  it("prefers an 'unavailable' reason over a mere preference, matching what the chip actually asks", () => {
    const answer = swapIngredient({
      originalName: 'chicken breast',
      candidates: [
        { substituteName: 'tea with milk and sugar', ratio: 1, reason: 'preference', note: null },
        { substituteName: 'egg whites', ratio: 1.6, reason: 'unavailable', note: 'Three eggs for 100 g chicken.' },
      ],
    });
    expect(answer.kind).toBe('substitution');
    if (answer.kind === 'substitution') expect(answer.substitute).toBe('egg whites');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/coach-swap-ingredient.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/swap-ingredient'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/coach/swap-ingredient.ts`:

```ts
import type { CoachAnswer } from './types';

export interface SubstituteCandidate {
  substituteName: string;
  ratio: number;
  reason:
    | 'unavailable'
    | 'cheaper'
    | 'vegetarian'
    | 'vegan'
    | 'allergy'
    | 'no_cook'
    | 'no_fridge'
    | 'preference'
    | 'higher_protein';
  note: string | null;
}

export interface SwapIngredientInput {
  originalName: string;
  candidates: SubstituteCandidate[];
}

/**
 * "I have no eggs" is the chip's own wording, so an 'unavailable' reason row
 * is the most relevant match when one exists; the rest of the order is a
 * reasonable next-best guess, not load-bearing since public.ingredient_substitutions
 * has at most a handful of rows per food today.
 */
const PREFERRED_REASON_ORDER: SubstituteCandidate['reason'][] = [
  'unavailable',
  'allergy',
  'vegetarian',
  'vegan',
  'no_cook',
  'no_fridge',
  'higher_protein',
  'cheaper',
  'preference',
];

export function swapIngredient(input: SwapIngredientInput): CoachAnswer {
  if (input.candidates.length === 0) {
    return {
      kind: 'unavailable',
      reason: `We don't have a substitute on file for ${input.originalName} yet.`,
    };
  }

  const best = input.candidates
    .slice()
    .sort((a, b) => PREFERRED_REASON_ORDER.indexOf(a.reason) - PREFERRED_REASON_ORDER.indexOf(b.reason))[0];

  return {
    kind: 'substitution',
    original: input.originalName,
    substitute: best.substituteName,
    ratio: best.ratio,
    note: best.note,
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/coach-swap-ingredient.test.ts`
Expected: PASS, all 3 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coach/swap-ingredient.ts tests/coach-swap-ingredient.test.ts
git commit -m "$(cat <<'EOF'
Add the swap_ingredient coach intent handler

Picks the most relevant ingredient_substitutions row (preferring an
'unavailable' reason, matching the chip's own "I have no eggs"
wording), and answers honestly when a food has no substitute on file
- true for most of the 132 seeded foods, since only 17 rows exist.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: `time_boxed_workout` intent handler

**Files:**
- Create: `src/lib/coach/time-boxed-workout.ts`
- Create: `tests/coach-time-boxed-workout.test.ts`

**Interfaces:**
- Consumes: `CoachAnswer` from Task 2; `CAPABILITIES` from `src/lib/engines/safety.ts` (existing).
- Produces (read by Task 11): `timeBoxedWorkout(input: TimeBoxedWorkoutInput): CoachAnswer`, `interface TimeBoxedWorkoutInput`, `interface WorkoutCandidate`, all from `src/lib/coach/time-boxed-workout.ts`.

- [ ] **Step 1: Write the failing tests**

Create `tests/coach-time-boxed-workout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CAPABILITIES } from '@/lib/engines/safety';
import { timeBoxedWorkout, type WorkoutCandidate } from '@/lib/coach/time-boxed-workout';

const candidate = (over: Partial<WorkoutCandidate> = {}): WorkoutCandidate => ({
  name: 'Home full body A',
  minutes: 15,
  focus: 'full body',
  hasHighImpact: false,
  apartmentFriendly: true,
  ...over,
});

describe('timeBoxedWorkout', () => {
  it('picks a candidate that fits the time given', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Too long', minutes: 30 }), candidate({ name: 'Fits', minutes: 15 })],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Fits');
  });

  it('excludes high-impact work when a safety flag restricts high intensity, even if it is the only fit', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Jump squats circuit', hasHighImpact: true })],
      restrictions: new Set([CAPABILITIES.HIGH_INTENSITY]),
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('allows high-impact work when nothing restricts it', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Jump squats circuit', hasHighImpact: true })],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
  });

  it('prefers an apartment-friendly option over an equally-fitting one that is not', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [
        candidate({ name: 'Needs a yard', minutes: 15, apartmentFriendly: false }),
        candidate({ name: 'Apartment safe', minutes: 15, apartmentFriendly: true }),
      ],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Apartment safe');
  });

  it('uses as much of the available time as fits, among equally safe options', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 20,
      candidates: [candidate({ name: 'Shorter', minutes: 10 }), candidate({ name: 'Longer', minutes: 20 })],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Longer');
  });

  it('answers honestly when nothing fits', () => {
    const answer = timeBoxedWorkout({ minutesAvailable: 5, candidates: [], restrictions: new Set() });
    expect(answer.kind).toBe('unavailable');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/coach-time-boxed-workout.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/time-boxed-workout'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/coach/time-boxed-workout.ts`:

```ts
import { CAPABILITIES } from '@/lib/engines/safety';
import type { CoachAnswer } from './types';

export interface WorkoutCandidate {
  name: string;
  minutes: number;
  focus: string;
  hasHighImpact: boolean;
  apartmentFriendly: boolean;
}

export interface TimeBoxedWorkoutInput {
  minutesAvailable: number;
  candidates: WorkoutCandidate[];
  /** From restrictionsFrom() over this user's open safety_flags rows. */
  restrictions: Set<string>;
}

/**
 * "I only have 15 minutes" must never trade safety for fitting the clock -
 * a high-impact suggestion for someone with a HIGH_INTENSITY restriction is
 * excluded outright, even when it is the only candidate that fits the time
 * given (design spec: "the exact failure that metadata was added to
 * prevent"). Apartment-friendliness is a soft preference, not a hard
 * exclusion, since most of this audience is at home but not all of it.
 */
export function timeBoxedWorkout(input: TimeBoxedWorkoutInput): CoachAnswer {
  const highIntensityRestricted = input.restrictions.has(CAPABILITIES.HIGH_INTENSITY);

  const eligible = input.candidates.filter(
    (c) => c.minutes <= input.minutesAvailable && !(highIntensityRestricted && c.hasHighImpact),
  );

  if (eligible.length === 0) {
    return {
      kind: 'unavailable',
      reason: `Nothing in ${input.minutesAvailable} minutes fits what's safe for you right now.`,
    };
  }

  const [chosen] = eligible.slice().sort((a, b) => {
    if (a.apartmentFriendly !== b.apartmentFriendly) return a.apartmentFriendly ? -1 : 1;
    return b.minutes - a.minutes;
  });

  return { kind: 'workout', name: chosen.name, minutes: chosen.minutes, focus: chosen.focus };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- tests/coach-time-boxed-workout.test.ts`
Expected: PASS, all 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coach/time-boxed-workout.ts tests/coach-time-boxed-workout.test.ts
git commit -m "$(cat <<'EOF'
Add the time_boxed_workout coach intent handler

Excludes high-impact candidates outright when a safety flag restricts
CAPABILITIES.HIGH_INTENSITY, even if that leaves nothing eligible -
never trades safety for fitting the clock. Apartment-friendliness is
a soft preference among safe candidates, and answers honestly when
nothing fits.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: `missed_workout` intent handler and `countTrailingMissedDays`

**Files:**
- Modify: `src/lib/engines/adherence.ts`
- Create: `src/lib/coach/missed-workout.ts`
- Create: `tests/coach-missed-workout.test.ts`

**Interfaces:**
- Consumes: `recoveryPlan(missedDays: number)` from `src/lib/engines/adherence.ts` (existing).
- Produces (read by Task 11): `countTrailingMissedDays(rows: { planDate: string; status: string }[], today: string): number` added to `src/lib/engines/adherence.ts`; `missedWorkoutAnswer(missedDays: number): CoachAnswer` from `src/lib/coach/missed-workout.ts`.

- [ ] **Step 1: Write the failing tests**

Create `tests/coach-missed-workout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { countTrailingMissedDays } from '@/lib/engines/adherence';
import { missedWorkoutAnswer } from '@/lib/coach/missed-workout';

describe('countTrailingMissedDays', () => {
  it('counts a run of skipped days ending today', () => {
    const rows = [
      { planDate: '2026-09-24', status: 'skipped' },
      { planDate: '2026-09-23', status: 'skipped' },
      { planDate: '2026-09-22', status: 'completed' },
    ];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(2);
  });

  it('stops counting at the first completed day', () => {
    const rows = [
      { planDate: '2026-09-24', status: 'completed' },
      { planDate: '2026-09-23', status: 'skipped' },
    ];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(0);
  });

  it('treats a moved session the same as a skipped one', () => {
    const rows = [{ planDate: '2026-09-24', status: 'moved' }];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(1);
  });

  it('stops at a day with no planned session at all', () => {
    const rows = [{ planDate: '2026-09-24', status: 'skipped' }];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(1);
    // 2026-09-23 has no row - the gap ends the streak rather than being
    // treated as an implicit miss.
  });

  it('returns 0 when there is nothing recorded for today', () => {
    expect(countTrailingMissedDays([], '2026-09-24')).toBe(0);
  });
});

describe('missedWorkoutAnswer', () => {
  it('wraps recoveryPlan() into a recovery CoachAnswer', () => {
    const answer = missedWorkoutAnswer(0);
    expect(answer.kind).toBe('recovery');
    if (answer.kind === 'recovery') {
      expect(answer.headline).toBe('One day off plan. That is genuinely fine.');
      expect(answer.steps.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/coach-missed-workout.test.ts`
Expected: FAIL — `countTrailingMissedDays is not a function` (or module-not-found for `missed-workout`), and note the exact `recoveryPlan(0)` headline text by reading `src/lib/engines/adherence.ts` before asserting it, so the assertion matches the real string rather than a guess.

- [ ] **Step 3: Add `countTrailingMissedDays` to `adherence.ts`**

In `src/lib/engines/adherence.ts`, add (near `recoveryPlan`):

```ts
/**
 * How many of the most recent days, walking backward from `today`, were
 * skipped or moved with no gap and no completed day in between. Stops at
 * the first day that is completed, partial, still only planned, rest, or
 * missing a row entirely - each of those ends the streak rather than
 * counting as a miss.
 */
export function countTrailingMissedDays(
  rows: { planDate: string; status: string }[],
  today: string,
): number {
  const byDate = new Map(rows.map((r) => [r.planDate, r.status]));
  let count = 0;
  const cursor = new Date(`${today}T00:00:00.000Z`);

  for (let i = 0; i < 60; i += 1) {
    const dateStr = cursor.toISOString().slice(0, 10);
    const status = byDate.get(dateStr);
    if (status !== 'skipped' && status !== 'moved') break;
    count += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return count;
}
```

- [ ] **Step 4: Write the intent handler**

Create `src/lib/coach/missed-workout.ts`:

```ts
import { recoveryPlan } from '@/lib/engines/adherence';
import type { CoachAnswer } from './types';

export function missedWorkoutAnswer(missedDays: number): CoachAnswer {
  const plan = recoveryPlan(missedDays);
  return { kind: 'recovery', headline: plan.headline, steps: plan.steps, ask: plan.ask };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- tests/coach-missed-workout.test.ts`
Expected: PASS, all 6 tests. If the `recoveryPlan(0)` headline assertion fails, fix the assertion to match the real string from `src/lib/engines/adherence.ts` - do not change `recoveryPlan` itself, which is existing, already-relied-upon behavior.

- [ ] **Step 6: Run the full suite**

Run: `npm test`
Expected: PASS. `tests/adaptation.test.ts` already imports `recoveryPlan`/`scoreAdherence` from this same file - confirm adding `countTrailingMissedDays` alongside them did not change either export's behavior.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engines/adherence.ts src/lib/coach/missed-workout.ts tests/coach-missed-workout.test.ts
git commit -m "$(cat <<'EOF'
Add the missed_workout coach intent handler

countTrailingMissedDays() counts a trailing run of skipped/moved
workout_plans days, stopping at the first completed, rest, still-only-
planned, or missing day. missedWorkoutAnswer() wraps the existing
recoveryPlan() into a CoachAnswer - no new recovery logic, reusing
what adherence.ts already decides.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: `what_to_eat_now` and `budget_meal` intent handlers

**Files:**
- Create: `src/lib/coach/what-to-eat-now.ts`
- Create: `src/lib/coach/budget-meal.ts`
- Create: `tests/coach-what-to-eat-now.test.ts`
- Create: `tests/coach-budget-meal.test.ts`

**Interfaces:**
- Consumes: `CoachAnswer` from Task 2.
- Produces (read by Task 11): `whatToEatNow(input: WhatToEatNowInput): CoachAnswer`, `interface WhatToEatNowInput`, `interface FoodCandidate`, from `src/lib/coach/what-to-eat-now.ts`; `budgetMealAnswer(): CoachAnswer` from `src/lib/coach/budget-meal.ts`.

- [ ] **Step 1: Write the failing test for `budget_meal` (the simpler of the two)**

Create `tests/coach-budget-meal.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { budgetMealAnswer } from '@/lib/coach/budget-meal';

describe('budgetMealAnswer', () => {
  it('is honestly unavailable rather than a computed price', () => {
    const answer = budgetMealAnswer();
    expect(answer.kind).toBe('unavailable');
    if (answer.kind === 'unavailable') expect(answer.reason.length).toBeGreaterThan(10);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- tests/coach-budget-meal.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/budget-meal'`.

- [ ] **Step 3: Write `budget-meal.ts`**

Create `src/lib/coach/budget-meal.ts`:

```ts
import type { CoachAnswer } from './types';

/**
 * "I only have ₹80 for dinner" needs reconciled food prices to answer
 * honestly. public.food_prices has zero rows (design spec's own stated
 * blocker), and while public.foods.typical_cost_per_100g does have seed
 * values, they are unverified byproducts of nutrition seeding
 * (data_confidence 'low'/'medium', never reconciled as prices) - not a
 * foundation to hand someone an actual spending decision on. Kept
 * Unavailable per the approved design spec rather than silently building
 * on that seed data.
 */
export function budgetMealAnswer(): CoachAnswer {
  return {
    kind: 'unavailable',
    reason: 'Budget-based meal suggestions need reconciled food prices, and that data is not ready yet.',
  };
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npm test -- tests/coach-budget-meal.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing tests for `what_to_eat_now`**

Create `tests/coach-what-to-eat-now.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { whatToEatNow, type FoodCandidate } from '@/lib/coach/what-to-eat-now';

const idli: FoodCandidate = {
  name: 'Idli',
  kcalPer100g: 128,
  proteinPer100g: 3.4,
  defaultServingG: 40,
  typicalCostPer100g: 2.5,
};
const curdRice: FoodCandidate = {
  name: 'Curd rice',
  kcalPer100g: 120,
  proteinPer100g: 3.5,
  defaultServingG: 200,
  typicalCostPer100g: 3.0,
};

describe('whatToEatNow', () => {
  it('returns distinct cheapest and best-fit options when they differ', () => {
    const answer = whatToEatNow({ candidates: [idli, curdRice], remainingKcal: 900, remainingProteinG: 7 });
    expect(answer.kind).toBe('food_options');
    if (answer.kind === 'food_options') {
      expect(answer.options).toHaveLength(2);
      const kinds = answer.options.map((o) => o.matchedOn).sort();
      expect(kinds).toEqual(['best_fit', 'cheapest']);
    }
  });

  it('dedupes to one option when the same food wins on both dimensions', () => {
    const onlyFood: FoodCandidate = { ...idli };
    const answer = whatToEatNow({ candidates: [onlyFood], remainingKcal: 900, remainingProteinG: 3.4 });
    expect(answer.kind).toBe('food_options');
    if (answer.kind === 'food_options') expect(answer.options).toHaveLength(1);
  });

  it('falls back to the full pool rather than going empty when nothing fits the remaining kcal', () => {
    const answer = whatToEatNow({ candidates: [idli], remainingKcal: 10, remainingProteinG: 3.4 });
    expect(answer.kind).toBe('food_options');
  });

  it('answers honestly when there are no candidates at all', () => {
    const answer = whatToEatNow({ candidates: [], remainingKcal: 900, remainingProteinG: 30 });
    expect(answer.kind).toBe('unavailable');
  });

  it('says plainly that cooking time and daily budget are not accounted for', () => {
    const answer = whatToEatNow({ candidates: [idli, curdRice], remainingKcal: 900, remainingProteinG: 7 });
    expect(answer.kind).toBe('food_options');
    if (answer.kind === 'food_options') {
      expect(answer.note).toMatch(/cooking time|budget/i);
    }
  });
});
```

- [ ] **Step 6: Run the tests to verify they fail**

Run: `npm test -- tests/coach-what-to-eat-now.test.ts`
Expected: FAIL — `Cannot find module '@/lib/coach/what-to-eat-now'`.

- [ ] **Step 7: Write `what-to-eat-now.ts`**

Create `src/lib/coach/what-to-eat-now.ts`:

```ts
import type { CoachAnswer } from './types';

export interface FoodCandidate {
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
  defaultServingG: number | null;
  typicalCostPer100g: number | null;
}

/**
 * "What should I eat now?" per COACH_SYSTEM asks for cheapest, quickest, and
 * best-fit, all within budget. This handler delivers two of those three:
 * cheapest and best protein fit, both computed from real public.foods
 * columns. "Quickest" has no backing data (no prep-time column on foods,
 * and public.recipes - which does have one - has zero seeded rows), and
 * "within budget" has no numeric per-day figure available to filter on.
 * The note says so rather than silently pretending to filter on either -
 * see this plan's Global Constraints for the full reasoning.
 */
export interface WhatToEatNowInput {
  candidates: FoodCandidate[];
  remainingKcal: number;
  remainingProteinG: number;
}

function servingFacts(food: FoodCandidate) {
  const grams = food.defaultServingG ?? 100;
  return {
    grams,
    kcal: Math.round((food.kcalPer100g * grams) / 100),
    proteinG: Math.round(((food.proteinPer100g * grams) / 100) * 10) / 10,
    costRupees:
      food.typicalCostPer100g == null
        ? null
        : Math.round(((food.typicalCostPer100g * grams) / 100) * 100) / 100,
  };
}

export function whatToEatNow(input: WhatToEatNowInput): CoachAnswer {
  const withinRemaining = input.candidates.filter((f) => servingFacts(f).kcal <= input.remainingKcal);
  const pool = withinRemaining.length > 0 ? withinRemaining : input.candidates;

  if (pool.length === 0) {
    return { kind: 'unavailable', reason: 'There is nothing in the food database to suggest right now.' };
  }

  const priced = pool.filter((f) => f.typicalCostPer100g != null);
  const cheapest =
    priced.length > 0
      ? priced.slice().sort((a, b) => servingFacts(a).costRupees! - servingFacts(b).costRupees!)[0]
      : null;

  const bestFit = pool
    .slice()
    .sort(
      (a, b) =>
        Math.abs(servingFacts(a).proteinG - input.remainingProteinG) -
        Math.abs(servingFacts(b).proteinG - input.remainingProteinG),
    )[0];

  const picks: [FoodCandidate, 'best_fit' | 'cheapest'][] = [[bestFit, 'best_fit']];
  if (cheapest) picks.push([cheapest, 'cheapest']);

  const seen = new Set<string>();
  const options: Extract<CoachAnswer, { kind: 'food_options' }>['options'] = [];
  for (const [food, matchedOn] of picks) {
    if (seen.has(food.name)) continue;
    seen.add(food.name);
    const facts = servingFacts(food);
    options.push({
      name: food.name,
      grams: facts.grams,
      kcal: facts.kcal,
      proteinG: facts.proteinG,
      costRupees: facts.costRupees,
      matchedOn,
    });
  }

  return {
    kind: 'food_options',
    options,
    note:
      'Ranked on protein fit and cost from what is in the food database - cooking time and your ' +
      'daily budget are not tracked yet.',
  };
}
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npm test -- tests/coach-what-to-eat-now.test.ts`
Expected: PASS, all 5 tests.

- [ ] **Step 9: Run the full suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add src/lib/coach/what-to-eat-now.ts src/lib/coach/budget-meal.ts tests/coach-what-to-eat-now.test.ts tests/coach-budget-meal.test.ts
git commit -m "$(cat <<'EOF'
Add the what_to_eat_now and budget_meal coach intent handlers

what_to_eat_now ranks real public.foods rows on protein fit and cost
- the two of COACH_SYSTEM's three promised dimensions the current
schema can actually back; its note says plainly that cooking time and
a numeric daily budget are not tracked. budget_meal stays Unavailable
per the approved design spec, since foods.typical_cost_per_100g is
unverified seed data, not a reconciled price.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Add `POST` to the guarded-actions regression sweep

**Files:**
- Modify: `tests/guarded-actions.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing later tasks depend on.

This task only extends the existing regression test's `GUARDED_SITES` list ahead of Task 11 writing the file it will scan, so the guard is checked by the same mechanism as every other gated write in this codebase the moment the route exists.

- [ ] **Step 1: Read the current end of `GUARDED_SITES`**

Confirm the array in `tests/guarded-actions.test.ts` currently ends with the two reminder entries added in Phase 4b:

```ts
  { file: 'src/lib/actions/reminders.ts', exportName: 'createReminder' },
  { file: 'src/lib/actions/reminders.ts', exportName: 'setReminderActive' },
];
```

- [ ] **Step 2: Add the coach route's entry**

Change it to:

```ts
  { file: 'src/lib/actions/reminders.ts', exportName: 'createReminder' },
  { file: 'src/lib/actions/reminders.ts', exportName: 'setReminderActive' },
  { file: 'src/app/api/coach/route.ts', exportName: 'POST' },
];
```

This works unmodified because the test's `functionBody()` helper extracts a named exported function's body by regex over the file's source text - `export async function POST(...)` matches the same shape as `export async function createReminder(...)`, so no change to the test helper itself is needed.

- [ ] **Step 3: Confirm the test currently fails for the right reason**

Run: `npm test -- tests/guarded-actions.test.ts`
Expected: FAIL — the new site's test cannot find `src/app/api/coach/route.ts` yet (it does not exist until Task 11). This is the expected, correct failure for this task; do not treat it as a blocker to fix here.

- [ ] **Step 4: Commit**

```bash
git add tests/guarded-actions.test.ts
git commit -m "$(cat <<'EOF'
Add the coach route to the guarded-actions regression sweep

Extends GUARDED_SITES ahead of the route's own task, so the moment
/api/coach exists its POST handler is checked for requireCategoryEnabled(
the same way every other gated write in this codebase already is.
Fails until Task 11 creates the route file - expected at this point.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 11: The `/api/coach` route

**Files:**
- Create: `src/app/api/coach/route.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–9 (`getCoachContext`, `buildCoachContext`/`COACH_SYSTEM`/`COACH_INTENT_SYSTEM` from `src/lib/ai/prompts.ts`, `coachIntentSchema`/`coachReplySchema` from `src/lib/ai/schemas.ts`, `safetyReply`, `describeCoachAnswer`, all six intent handlers, `countTrailingMissedDays`), plus existing `requireCategoryEnabled` (`src/lib/data/categories.ts`), `restrictionsFrom`/`SafetyFlag` (`src/lib/engines/safety.ts`), `MODELS`/`aiConfigured`/`supabaseConfigured` (`src/lib/config.ts`), `createClient` (`src/lib/supabase/server.ts`).
- Produces (read by Task 12): `POST /api/coach` accepting `{ message: string }`, returning `{ reply: string; answer: CoachAnswer | null; safetyConcern: string; suggestedActions: {label,action}[]; rememberedFacts: {kind,key,value}[] }` on success, or `{ error: string; message?: string }` with a non-2xx status on failure.

This route is the integration point for a live AI provider and a live database - it is verified live (Step 4 below), the same convention Task 3 and every prior phase's route-level task in this repo already follows, not a mocked unit test.

- [ ] **Step 1: Write the route**

Create `src/app/api/coach/route.ts`:

```ts
import { NextResponse } from 'next/server';
import { generateObject } from 'ai';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { aiConfigured, supabaseConfigured, MODELS } from '@/lib/config';
import { requireCategoryEnabled } from '@/lib/data/categories';
import { getCoachContext } from '@/lib/data/coach';
import { buildCoachContext, COACH_SYSTEM, COACH_INTENT_SYSTEM } from '@/lib/ai/prompts';
import { coachIntentSchema, coachReplySchema } from '@/lib/ai/schemas';
import { safetyReply } from '@/lib/coach/safety-responses';
import { describeCoachAnswer } from '@/lib/coach/describe-answer';
import { canIEatX } from '@/lib/coach/can-i-eat-x';
import { swapIngredient, type SubstituteCandidate } from '@/lib/coach/swap-ingredient';
import { timeBoxedWorkout } from '@/lib/coach/time-boxed-workout';
import { missedWorkoutAnswer } from '@/lib/coach/missed-workout';
import { whatToEatNow } from '@/lib/coach/what-to-eat-now';
import { budgetMealAnswer } from '@/lib/coach/budget-meal';
import type { CoachAnswer } from '@/lib/coach/types';
import { countTrailingMissedDays } from '@/lib/engines/adherence';
import { restrictionsFrom, type SafetyFlag } from '@/lib/engines/safety';

export const maxDuration = 60;

const requestSchema = z.object({ message: z.string().trim().min(1).max(500) });

type Supabase = Awaited<ReturnType<typeof createClient>>;

interface FoodRow {
  id: string;
  name: string;
  kcal_per_100g: number;
  protein_per_100g: number;
  default_serving_g: number | null;
  allergens: string[];
}

async function findFood(supabase: Supabase, name: string): Promise<FoodRow | null> {
  const { data: matches } = await supabase.rpc('search_foods', { q: name, max_results: 1 });
  const id = (matches as { id: string }[] | null)?.[0]?.id;
  if (!id) return null;

  const { data } = await supabase
    .from('foods')
    .select('id, name, kcal_per_100g, protein_per_100g, default_serving_g, allergens')
    .eq('id', id)
    .maybeSingle();

  return (data as FoodRow) ?? null;
}

export async function POST(request: Request) {
  if (!aiConfigured) {
    return NextResponse.json(
      { error: 'ai_unavailable', message: 'The chat coach is not configured on this deployment.' },
      { status: 503 },
    );
  }
  if (!supabaseConfigured) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }

  let message: string;
  try {
    const body = await request.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'bad_request', message: 'Say something first.' }, { status: 400 });
    }
    message = parsed.data.message;
  } catch {
    return NextResponse.json({ error: 'bad_request', message: 'Malformed request.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }
  const userId = auth.user.id;

  const guard = await requireCategoryEnabled(supabase, userId, 'coach');
  if (!guard.ok) {
    return NextResponse.json({ error: 'category_disabled', message: guard.error }, { status: 403 });
  }

  const ctx = await getCoachContext();
  const grounding = buildCoachContext(ctx);

  let intent;
  try {
    const result = await generateObject({
      model: MODELS.fast,
      schema: coachIntentSchema,
      system: COACH_INTENT_SYSTEM,
      messages: [{ role: 'user', content: message }],
    });
    intent = result.object;
  } catch (error) {
    console.error('coach intent classification failed', error);
    return NextResponse.json(
      { error: 'classification_failed', message: 'We could not understand that just now. Please try again.' },
      { status: 502 },
    );
  }

  let answer: CoachAnswer | null = null;

  try {
    switch (intent.intent) {
      case 'can_i_eat_x': {
        const food = intent.foodName ? await findFood(supabase, intent.foodName) : null;
        answer = food
          ? canIEatX({
              food: {
                name: food.name,
                kcalPer100g: Number(food.kcal_per_100g),
                proteinPer100g: Number(food.protein_per_100g),
                defaultServingG: food.default_serving_g == null ? null : Number(food.default_serving_g),
                allergens: food.allergens ?? [],
              },
              remainingKcal: ctx.remainingKcal,
              userAllergies: ctx.allergies,
            })
          : { kind: 'unavailable', reason: `I don't have "${intent.foodName ?? 'that'}" in the food database yet.` };
        break;
      }

      case 'swap_ingredient': {
        const original = intent.foodName ? await findFood(supabase, intent.foodName) : null;
        if (!original) {
          answer = { kind: 'unavailable', reason: `I don't have "${intent.foodName ?? 'that'}" in the food database yet.` };
          break;
        }
        const { data: subRows } = await supabase
          .from('ingredient_substitutions')
          .select('ratio, reason, note, substitute:substitute_id(name)')
          .eq('food_id', original.id);
        answer = swapIngredient({
          originalName: original.name,
          candidates: (subRows ?? []).map((r) => ({
            substituteName: (r.substitute as unknown as { name: string } | null)?.name ?? 'an alternative',
            ratio: Number(r.ratio),
            reason: r.reason as SubstituteCandidate['reason'],
            note: (r.note as string | null) ?? null,
          })),
        });
        break;
      }

      case 'time_boxed_workout': {
        const minutes = intent.minutesAvailable ?? 15;
        const [{ data: workoutRows }, { data: flagRows }] = await Promise.all([
          supabase
            .from('workouts')
            .select('name, focus, minutes, workout_exercises(exercise:exercise_id(impact_level, apartment_friendly))')
            .lte('minutes', minutes)
            .order('minutes', { ascending: false })
            .limit(20),
          supabase
            .from('safety_flags')
            .select('code, severity, reason, guidance, restricts')
            .eq('user_id', userId)
            .is('resolved_at', null),
        ]);

        type ExerciseRow = { impact_level: string; apartment_friendly: boolean };
        answer = timeBoxedWorkout({
          minutesAvailable: minutes,
          restrictions: restrictionsFrom((flagRows ?? []) as SafetyFlag[]),
          candidates: (workoutRows ?? []).map((w) => {
            const exercises = ((w.workout_exercises ?? []) as { exercise: ExerciseRow | null }[])
              .map((we) => we.exercise)
              .filter((e): e is ExerciseRow => e !== null);
            return {
              name: w.name as string,
              minutes: w.minutes as number,
              focus: w.focus as string,
              hasHighImpact: exercises.some((e) => e.impact_level === 'high'),
              apartmentFriendly: exercises.every((e) => e.apartment_friendly !== false),
            };
          }),
        });
        break;
      }

      case 'missed_workout': {
        const today = new Date().toISOString().slice(0, 10);
        const { data: planRows } = await supabase
          .from('workout_plans')
          .select('plan_date, status')
          .eq('user_id', userId)
          .lte('plan_date', today)
          .order('plan_date', { ascending: false })
          .limit(14);
        const missedDays = countTrailingMissedDays(
          (planRows ?? []).map((r) => ({ planDate: r.plan_date as string, status: r.status as string })),
          today,
        );
        answer = missedWorkoutAnswer(missedDays);
        break;
      }

      case 'what_to_eat_now': {
        let query = supabase
          .from('foods')
          .select(
            'name, kcal_per_100g, protein_per_100g, default_serving_g, typical_cost_per_100g, allergens, is_vegetarian, is_vegan, food_state',
          )
          .eq('is_public', true)
          .neq('food_state', 'raw')
          .limit(40);
        if (ctx.diet === 'vegan') query = query.eq('is_vegan', true);
        else if (ctx.diet === 'vegetarian') query = query.eq('is_vegetarian', true);
        const { data: foodRows } = await query;

        const candidates = (foodRows ?? [])
          .filter(
            (f) =>
              !ctx.allergies.some((a) => ((f.allergens as string[]) ?? []).some((x) => x.toLowerCase() === a.toLowerCase())),
          )
          .map((f) => ({
            name: f.name as string,
            kcalPer100g: Number(f.kcal_per_100g),
            proteinPer100g: Number(f.protein_per_100g),
            defaultServingG: f.default_serving_g == null ? null : Number(f.default_serving_g),
            typicalCostPer100g: f.typical_cost_per_100g == null ? null : Number(f.typical_cost_per_100g),
          }));

        answer = whatToEatNow({ candidates, remainingKcal: ctx.remainingKcal, remainingProteinG: ctx.remainingProteinG });
        break;
      }

      case 'budget_meal':
        answer = budgetMealAnswer();
        break;

      case 'fallback':
        answer = null;
        break;
    }
  } catch (error) {
    console.error('coach intent handling failed', intent.intent, error);
    answer = { kind: 'unavailable', reason: 'Something went wrong finding that. Please try again.' };
  }

  const facts = answer
    ? `\n\nFacts to frame in your reply, exactly as given - do not change any number:\n${describeCoachAnswer(answer)}`
    : '';

  let reply;
  try {
    const result = await generateObject({
      model: MODELS.coach,
      schema: coachReplySchema,
      system: COACH_SYSTEM,
      messages: [{ role: 'user', content: `${grounding}${facts}\n\nUser said: ${message}` }],
    });
    reply = result.object;
  } catch (error) {
    console.error('coach reply generation failed', error);
    return NextResponse.json(
      { error: 'reply_failed', message: 'We could not put together a reply just now. Please try again.' },
      { status: 502 },
    );
  }

  if (reply.safetyConcern !== 'none') {
    return NextResponse.json({
      reply: safetyReply(reply.safetyConcern),
      answer: null,
      safetyConcern: reply.safetyConcern,
      suggestedActions: [],
      rememberedFacts: [],
    });
  }

  return NextResponse.json({
    reply: reply.reply,
    answer,
    safetyConcern: 'none',
    suggestedActions: reply.suggestedActions,
    rememberedFacts: reply.rememberedFacts,
  });
}
```

- [ ] **Step 2: Run the guarded-actions test from Task 10**

Run: `npm test -- tests/guarded-actions.test.ts`
Expected: PASS now that the file exists and its `POST` body contains `requireCategoryEnabled(`.

- [ ] **Step 3: Type-check and run the full suite**

Run: `npx tsc --noEmit` then `npm test`
Expected: both PASS. The Supabase embedded-select syntax (`substitute:substitute_id(name)`, `workout_exercises(exercise:exercise_id(...))`) type-checks loosely through the generated client's `any`-ish return shape in this codebase's existing usage - if `tsc` flags it, adjust the row type casts (not the query shape) to match, the same way `swap_ingredient`'s branch already casts `r.substitute` explicitly.

- [ ] **Step 4: Verify live against the real project**

Using the disposable-test-user technique already established (Task 3 Step 3, and the reminders/fitness-guard plans before it):

1. Create a test user with `reminders`-style category enabling: enable the `fitness` category (which makes `coach` visible per `isCategoryVisible`'s parent-key rule) via `user_categories`, and get the user past onboarding so `getDayView()` returns real data, not the sample profile.
2. POST `{ "message": "What should I eat now?" }` to the route (call the exported `POST` directly with a constructed `Request`, or run the dev server and `fetch` it, signed in as the test user - whichever this environment's existing live-verification scripts already do). Confirm a 200 response with a non-empty `reply` and an `answer.kind === 'food_options'`.
3. POST `{ "message": "Can I eat idli?" }`. Confirm `answer.kind === 'single_food'` with real `kcal`/`proteinG` matching the seeded `idli` row's numbers scaled to its `default_serving_g`.
4. POST `{ "message": "I have no eggs" }`. Confirm either a `substitution` answer (egg is one of the 17 seeded substitution rows) or an honest `unavailable` if the lookup misses - report which.
5. POST `{ "message": "I only have 15 minutes" }`. Confirm `answer.kind` is `workout` or `unavailable`, never a crash.
6. POST `{ "message": "I skipped my workout" }` with no `workout_plans` rows for that user. Confirm `answer.kind === 'recovery'` with `missedDays: 0`'s headline.
7. Disable the `fitness` category for that user and POST again. Confirm a 403 `category_disabled` response.
8. Delete the test user and its rows.

Report the actual results of every one of these calls, not code inspection - this is the first time this route has ever called a live model, and the "Honest status" section of the design spec is explicit that nothing about the AI layer may be claimed proven without this.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/coach/route.ts
git commit -m "$(cat <<'EOF'
Add the /api/coach route

Classifies intent (MODELS.fast), dispatches to the matching pure
handler with data fetched here (never inside a handler), and asks
MODELS.coach for one sentence of framing over the handler's own
facts. A safetyConcern on that second call discards the model's
reply outright and substitutes canned text. Gated on the coach
category via requireCategoryEnabled, same as every other gated write.

Verified against the live project across all seven intents plus the
category-disabled path - see report for exact responses.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

Do not write this commit message's verification claim until Step 4 has actually been run and its real output observed.

---

### Task 12: Client wiring — turn the chips into a real chat

**Files:**
- Create: `src/components/coach-chat.tsx`
- Modify: `src/app/(app)/(fitness)/coach/page.tsx`

**Interfaces:**
- Consumes: `POST /api/coach` (Task 11).
- Produces: `CoachChat({ prompts }: { prompts: string[] })` from `src/components/coach-chat.tsx`. No other task consumes this.

- [ ] **Step 1: Write the client component**

Create `src/components/coach-chat.tsx`:

```tsx
'use client';

import { useState, useTransition } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Alert, Button, inputClass, inputStyle } from '@/components/ui';

interface CoachAnswer {
  kind: string;
  [key: string]: unknown;
}

interface CoachApiResponse {
  reply: string;
  answer: CoachAnswer | null;
  suggestedActions: { label: string; action: string }[];
}

/**
 * A single request/response turn with /api/coach - not a persisted thread.
 * Each chip or typed message is its own independent question, matching how
 * the chips have always been presented on this page.
 */
export function CoachChat({ prompts }: { prompts: string[] }) {
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CoachApiResponse | { error: string } | null>(null);

  function ask(text: string) {
    setMessage(text);
    startTransition(async () => {
      try {
        const res = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
        });
        const body = await res.json();
        startTransition(() => {
          setResult(res.ok ? body : { error: body.message ?? 'Something went wrong.' });
        });
      } catch {
        startTransition(() => setResult({ error: 'Could not reach the coach. Please try again.' }));
      }
    });
  }

  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {prompts.map((p) => (
          <li key={p}>
            <button
              type="button"
              disabled={pending}
              onClick={() => ask(p)}
              className="rounded-full px-3 py-2 text-sm disabled:opacity-50"
              style={{ background: 'var(--primary-light)', color: 'var(--primary-dark)' }}
            >
              {p}
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex gap-2">
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ask the coach anything..."
          className={inputClass}
          style={inputStyle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && message.trim() && !pending) ask(message.trim());
          }}
        />
        <Button disabled={pending || !message.trim()} onClick={() => ask(message.trim())}>
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />}
        </Button>
      </div>

      {pending ? (
        <p className="mt-4 text-sm" style={{ color: 'var(--fg-subtle)' }}>
          Thinking...
        </p>
      ) : result && 'error' in result ? (
        <div className="mt-4">
          <Alert tone="error">{result.error}</Alert>
        </div>
      ) : result ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm">{result.reply}</p>
          {renderAnswerCard(result.answer)}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The struct's own numbers, shown plainly - never just the model's prose.
 * Keeps this file's job to "display what the server decided", not to
 * reformat facts the server already computed correctly.
 */
function renderAnswerCard(answer: CoachAnswer | null) {
  if (!answer) return null;

  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4 text-[13px]" key={label}>
      <dt style={{ color: 'var(--fg-subtle)' }}>{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );

  switch (answer.kind) {
    case 'single_food':
      return (
        <dl className="space-y-1 rounded-[10px] p-3" style={{ background: 'var(--bg)' }}>
          {row('Portion', `${answer.grams as number} g`)}
          {row('Energy', `${answer.kcal as number} kcal`)}
          {row('Protein', `${answer.proteinG as number} g`)}
        </dl>
      );
    case 'allergy_conflict':
      return (
        <Alert tone="error">
          {answer.food as string} contains {answer.allergen as string}, which is on your allergy list.
        </Alert>
      );
    case 'food_options':
      return (
        <ul className="space-y-2">
          {(answer.options as { name: string; grams: number; kcal: number; proteinG: number }[]).map((o) => (
            <li key={o.name} className="rounded-[10px] p-3 text-[13px]" style={{ background: 'var(--bg)' }}>
              {o.name} - {o.grams} g, {o.kcal} kcal, {o.proteinG} g protein
            </li>
          ))}
        </ul>
      );
    case 'substitution':
      return (
        <p className="text-[13px]" style={{ color: 'var(--fg-muted)' }}>
          Swap {answer.original as string} for {answer.substitute as string} (ratio {answer.ratio as number}:1).
        </p>
      );
    case 'workout':
      return (
        <dl className="space-y-1 rounded-[10px] p-3" style={{ background: 'var(--bg)' }}>
          {row('Workout', answer.name as string)}
          {row('Time', `${answer.minutes as number} minutes`)}
        </dl>
      );
    case 'recovery':
      return (
        <ul className="list-disc space-y-1 pl-4 text-[13px]" style={{ color: 'var(--fg-muted)' }}>
          {(answer.steps as string[]).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      );
    case 'unavailable':
      return (
        <p className="text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
          {answer.reason as string}
        </p>
      );
    default:
      return null;
  }
}
```

- [ ] **Step 2: Wire it into the Coach page**

In `src/app/(app)/(fitness)/coach/page.tsx`, add the import:

```tsx
import { CoachChat } from '@/components/coach-chat';
```

Replace this block (the `<Section title="What you can ask">` body, currently rendering chips as plain `<li>` text plus the "not wired up yet" `Alert`):

```tsx
            <Section title="What you can ask">
              {/* Rendered as a list rather than buttons: there is no chat
                  endpoint behind them yet, and a control that looks pressable
                  but does nothing is worse than an honest example. */}
              <ul className="flex flex-wrap gap-2">
                {PROMPTS.map((p) => (
                  <li
                    key={p}
                    className="rounded-full px-3 py-2 text-sm"
                    style={{ background: 'var(--primary-light)', color: 'var(--primary-dark)' }}
                  >
                    {p}
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <Alert tone="info" title="The conversation is not wired up yet">
                  An AI provider is configured, but there is no chat endpoint behind these prompts
                  so far. The answers below come from the calculation engines and are live now.
                </Alert>
              </div>
            </Section>
```

with:

```tsx
            <Section title="Ask the coach">
              <CoachChat prompts={PROMPTS} />
            </Section>
```

The `Alert` import in this file may now be unused if nothing else in the file references it - check before removing; the file also renders `<Alert tone="info" ...>`-free content elsewhere via the `Unavailable`/`Panel` components, so confirm with a search of the file rather than assuming.

- [ ] **Step 3: Type-check and run the full suite**

Run: `npx tsc --noEmit` then `npm test`
Expected: both PASS.

- [ ] **Step 4: Manual verification**

Start the dev server (`npm run dev`), sign in as a real or test account with `fitness` (and therefore `coach`) enabled, go to `/coach`, click each of the nine chips in turn, and type one free-text message. Confirm: a loading state appears, a reply renders, and the structured card below it matches the reply's own claims (e.g. clicking "Can I eat biryani tonight?" shows the same kcal figure in both the prose and the card). Confirm `/coach` still renders `<Unavailable>` when `AI_GATEWAY_API_KEY` is unset, and confirms the category-disabled path (disable Fitness in Settings, reload `/coach`, ask something, confirm a plain error rather than a crash).

- [ ] **Step 5: Commit**

```bash
git add src/components/coach-chat.tsx "src/app/(app)/(fitness)/coach/page.tsx"
git commit -m "$(cat <<'EOF'
Wire the Coach page's chips to /api/coach

Chips and free text both POST to the route and render its reply plus
a structured card of the CoachAnswer's own numbers - never just the
model's prose - so a framing mismatch would be visibly checkable.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Final check

After Task 12, Phase 1 is feature-complete per the design spec: all six intents plus fallback are live behind `/api/coach`, safety interception discards rather than appends, and the Coach page's chips do something. Three scope notes carry forward explicitly rather than being silently resolved (see Global Constraints): `budget_meal` stays `<Unavailable>` despite unverified seed cost data existing, `what_to_eat_now` delivers two of three promised ranking dimensions, and `rememberedFacts` round-trip through the API without being persisted yet. Run the full test suite (`npm test`) and `npx tsc --noEmit` one more time before calling this done, and use `superpowers:finishing-a-development-branch` once all twelve tasks are committed and green.
