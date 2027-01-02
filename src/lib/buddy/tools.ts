import { tool } from 'ai';
import { z } from 'zod';
import { SPEND_CATEGORY_IDS, categoryLabel, type SpendCategory } from '@/lib/engines/money';
import {
  INTERVIEW_TOPICS,
  isDuplicateFact,
  nextInterviewState,
  normaliseFact,
  resolveDay,
  rupeesToPaise,
  type InterviewState,
} from '@/lib/engines/buddy';

/**
 * Buddy's hands: the only things the model can do besides talk.
 *
 * Each tool goes through the app's own save paths (handed in as a BuddyStore),
 * so a spend or meal saved by Buddy is exactly what the Money or Food screen
 * would have saved. The model never writes a row or a nutrition number itself.
 */

export const MEALS = [
  'breakfast',
  'morning_snack',
  'lunch',
  'afternoon_snack',
  'dinner',
  'evening_snack',
  'other',
] as const;
export type Meal = (typeof MEALS)[number];

export type FoodLogInput = {
  foodId: string;
  meal: Meal;
  logDate: string;
} & ({ serving: { unitLabel: string; count: number } } | { grams: number });

/** The data access the tools need, scoped to the signed-in owner. */
export interface BuddyStore {
  insertSpend(s: {
    amountPaise: number;
    category: SpendCategory;
    topic?: string;
    note?: string;
    spentOn: string;
  }): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  findFood(query: string): Promise<{ id: string; name: string } | null>;
  /** Household measures the database has for a food, e.g. piece (default), large. */
  servings(foodId: string): Promise<{ unitLabel: string; isDefault: boolean }[]>;
  fitnessOn(): Promise<boolean>;
  logFood(
    input: FoodLogInput,
  ): Promise<{ ok: true; logId: string; kcal: number; proteinG: number } | { ok: false; error: string }>;
  memories(): Promise<string[]>;
  addMemory(fact: string, source: 'interview' | 'chat'): Promise<void>;
  interviewState(): Promise<InterviewState>;
  saveInterviewState(s: InterviewState): Promise<void>;
}

export type SpendResult =
  | { kind: 'spend'; ok: true; spendId: string; label: string; amountPaise: number }
  | { kind: 'spend'; ok: false; error: string };

export type MealResult =
  | { kind: 'meal'; ok: true; logId: string; description: string; kcal: number }
  | { kind: 'meal'; ok: false; needsClarification?: string; error?: string };

/**
 * The measure to log: the one they said if the food has it (plural or case
 * ignored), else the food's default, else its only measure. Null means ask —
 * a wrong portion saved quietly is worse than one question.
 */
export function pickServing(
  servings: { unitLabel: string; isDefault: boolean }[],
  said: string | undefined,
): string | null {
  if (said) {
    const w = said.toLowerCase().trim();
    // "plates" → plate, "glasses" → glass, "katori" as is.
    const forms = new Set([w, w.replace(/s$/, ''), w.replace(/es$/, '')]);
    const hit = servings.find((x) => forms.has(x.unitLabel.toLowerCase()));
    return hit ? hit.unitLabel : null;
  }
  const def = servings.find((x) => x.isDefault);
  if (def) return def.unitLabel;
  return servings.length === 1 ? servings[0].unitLabel : null;
}

const day = z.enum(['today', 'yesterday']).optional().describe('yesterday for "nethu"; otherwise leave out');

export function buddyTools(deps: {
  store: BuddyStore;
  todayIso: string;
  memorySource: 'interview' | 'chat';
}) {
  const { store, todayIso, memorySource } = deps;

  return {
    save_spend: tool({
      description:
        'Save money the person spent. Call it as soon as they mention a spend. Use topic for their own words ("Petrol", "Gym"); use category only when one clearly fits.',
      inputSchema: z.object({
        amountRupees: z.number().describe('Amount in rupees, e.g. 300'),
        topic: z.string().trim().min(1).max(40).optional(),
        category: z.enum(SPEND_CATEGORY_IDS).optional(),
        note: z.string().trim().max(200).optional(),
        day,
      }),
      execute: async ({ amountRupees, topic, category, note, day }): Promise<SpendResult> => {
        const amountPaise = rupeesToPaise(amountRupees);
        if (amountPaise === null) return { kind: 'spend', ok: false, error: 'not_an_amount' };
        // A category that fits wins; their own words then go in the note.
        // With no category, their words become an own topic under Other.
        const cat: SpendCategory = category ?? 'other';
        const ownTopic = category && category !== 'other' ? undefined : topic;
        const fullNote = ownTopic || !topic ? note : [topic, note].filter(Boolean).join(' — ').slice(0, 200);
        const saved = await store.insertSpend({
          amountPaise,
          category: cat,
          topic: ownTopic,
          note: fullNote,
          spentOn: resolveDay(day, todayIso),
        });
        if (!saved.ok) return { kind: 'spend', ok: false, error: saved.error };
        const label = ownTopic ?? (topic ? `${categoryLabel(cat)} · ${topic}` : categoryLabel(cat));
        return { kind: 'spend', ok: true, spendId: saved.id, label, amountPaise };
      },
    }),

    save_meal: tool({
      description:
        'Log food the person ate. Give how many (count) or grams. If the amount is unclear, do not guess: leave both out and the tool will tell you what to ask.',
      inputSchema: z.object({
        food: z.string().trim().min(1).max(80).describe('Food name in English or as they said it, e.g. "dosa"'),
        count: z.number().positive().max(50).optional(),
        unit: z.string().trim().min(1).max(40).optional().describe('The measure they said: plate, cup, katori, piece…'),
        grams: z.number().positive().max(5000).optional(),
        meal: z.enum(MEALS).optional(),
        day,
      }),
      execute: async ({ food, count, unit, grams, meal, day }): Promise<MealResult> => {
        if (!(await store.fitnessOn())) return { kind: 'meal', ok: false, error: 'fitness_off' };

        const found = await store.findFood(food);
        if (!found) {
          return {
            kind: 'meal',
            ok: false,
            needsClarification: `I couldn't find "${food}" in the food list. Ask what it is or what it's made of.`,
          };
        }

        const base = { foodId: found.id, meal: meal ?? 'other', logDate: resolveDay(day, todayIso) } as const;
        let input: FoodLogInput;
        let description: string;

        if (grams !== undefined) {
          input = { ...base, grams };
          description = `${grams} g ${found.name}`;
        } else {
          const servings = await store.servings(found.id);
          const serving = pickServing(servings, unit);
          if (count === undefined || !serving) {
            const ways = servings.length ? servings.map((x) => x.unitLabel).join(' / ') : 'grams';
            return {
              kind: 'meal',
              ok: false,
              needsClarification: `Ask how much ${found.name} they had (in ${ways}).`,
            };
          }
          input = { ...base, serving: { unitLabel: serving, count } };
          description = `${count} ${serving} ${found.name}`;
        }

        const logged = await store.logFood(input);
        if (!logged.ok) return { kind: 'meal', ok: false, error: logged.error };
        return { kind: 'meal', ok: true, logId: logged.logId, description, kcal: Math.round(logged.kcal) };
      },
    }),

    remember: tool({
      description:
        'Keep a lasting fact about the person (routine, likes, money habits, how they want to be spoken to). One short English sentence. Never use it for a single spend or meal.',
      inputSchema: z.object({ fact: z.string().trim().min(1).max(200) }),
      execute: async ({ fact }) => {
        const clean = normaliseFact(fact);
        if (isDuplicateFact(clean, await store.memories())) {
          return { kind: 'memory' as const, saved: false, fact: clean };
        }
        await store.addMemory(clean, memorySource);
        return { kind: 'memory' as const, saved: true, fact: clean };
      },
    }),

    interview_progress: tool({
      description:
        'Track the get-to-know-you interview: start when it begins or resumes, topic_done after finishing a topic, pause when they say later or stop.',
      inputSchema: z.object({
        event: z.enum(['start', 'topic_done', 'pause']),
        topic: z.enum(INTERVIEW_TOPICS).optional(),
      }),
      execute: async ({ event, topic }) => {
        const cur = await store.interviewState();
        const next =
          event === 'topic_done'
            ? topic
              ? nextInterviewState(cur, { type: 'topic_done', topic })
              : cur
            : nextInterviewState(cur, { type: event });
        if (next !== cur) await store.saveInterviewState(next);
        return { kind: 'interview' as const, status: next.status, done: next.done };
      },
    }),
  };
}

export type BuddyTools = ReturnType<typeof buddyTools>;
