import { NextResponse } from 'next/server';
import { generateObject } from 'ai';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { aiConfigured, supabaseConfigured, MODELS } from '@/lib/config';
import { requireCategoryEnabled } from '@/lib/data/categories';
import { getCoachContext } from '@/lib/data/coach';
import { buildCoachContext, COACH_SYSTEM, COACH_INTENT_SYSTEM } from '@/lib/ai/prompts';
import { coachIntentSchema, coachReplySchema } from '@/lib/ai/schemas';
import { finalizeCoachResponse } from '@/lib/coach/finalize-response';
import { describeCoachAnswer } from '@/lib/coach/describe-answer';
import { canIEatX, conflictsWithDiet } from '@/lib/coach/can-i-eat-x';
import { firstAllergyMatch } from '@/lib/coach/allergy-match';
import { swapIngredient, type SubstituteCandidate } from '@/lib/coach/swap-ingredient';
import { timeBoxedWorkout } from '@/lib/coach/time-boxed-workout';
import { missedWorkoutAnswer } from '@/lib/coach/missed-workout';
import { whatToEatNow } from '@/lib/coach/what-to-eat-now';
import {
  EAT_NOW_EXCLUDED_CATEGORIES,
  EAT_NOW_EXCLUDED_STATES,
  eatNowPool,
  type EatNowRow,
} from '@/lib/coach/eat-now-pool';
import { budgetMealAnswer } from '@/lib/coach/budget-meal';
import type { CoachAnswer } from '@/lib/coach/types';
import { countTrailingMissedDays } from '@/lib/engines/adherence';
import { restrictionsFrom, type SafetyFlag } from '@/lib/engines/safety';
import type { Impact } from '@/lib/engines/video-recommendation';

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
  contains_dairy: boolean;
  contains_egg: boolean;
  is_vegetarian: boolean;
  is_vegan: boolean;
}

/**
 * Resolve a food name to one row.
 *
 * A generic name can match several foods ("biryani" only aliases to chicken
 * biryani today), so when a diet is given the best-ranked match that suits
 * it wins over a better-ranked one that does not. If nothing in the top few
 * suits the diet, the top match is returned anyway and canIEatX reports the
 * conflict as diet_conflict rather than silently saying yes.
 */
async function findFood(supabase: Supabase, name: string, diet?: string): Promise<FoodRow | null> {
  const { data: matches } = await supabase.rpc('search_foods', { q: name, max_results: diet ? 5 : 1 });
  const ids = ((matches as { id: string }[] | null) ?? []).map((m) => m.id);
  if (ids.length === 0) return null;

  const { data } = await supabase
    .from('foods')
    .select(
      'id, name, kcal_per_100g, protein_per_100g, default_serving_g, allergens, contains_dairy, contains_egg, is_vegetarian, is_vegan',
    )
    .in('id', ids);

  const rows = ((data ?? []) as FoodRow[])
    .slice()
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (rows.length === 0) return null;

  if (diet) {
    const suits = rows.find(
      (r) => !conflictsWithDiet(diet, { isVegetarian: r.is_vegetarian, isVegan: r.is_vegan }),
    );
    if (suits) return suits;
  }
  return rows[0];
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
  // A signed-in user with no active plan gets the sample profile from
  // getDayView(). Nothing the coach computes from it would be about them, so
  // it does not answer at all (design spec, "Degradation").
  if (ctx.isSample) {
    return NextResponse.json(
      { error: 'needs_plan', message: 'Finish setting up your plan before chatting with the coach.' },
      { status: 409 },
    );
  }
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
        const food = intent.foodName ? await findFood(supabase, intent.foodName, ctx.diet) : null;
        answer = food
          ? canIEatX({
              food: {
                name: food.name,
                kcalPer100g: Number(food.kcal_per_100g),
                proteinPer100g: Number(food.protein_per_100g),
                defaultServingG: food.default_serving_g == null ? null : Number(food.default_serving_g),
                allergens: food.allergens ?? [],
                containsDairy: food.contains_dairy === true,
                containsEgg: food.contains_egg === true,
                isVegetarian: food.is_vegetarian === true,
                isVegan: food.is_vegan === true,
              },
              remainingKcal: ctx.remainingKcal,
              userAllergies: ctx.allergies,
              userDiet: ctx.diet,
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
          .select(
            'ratio, reason, note, substitute:substitute_id(name, allergens, contains_dairy, contains_egg, is_vegetarian, is_vegan)',
          )
          .eq('food_id', original.id);

        type SubstituteRow = {
          name: string;
          allergens: string[] | null;
          contains_dairy: boolean;
          contains_egg: boolean;
          is_vegetarian: boolean;
          is_vegan: boolean;
        };
        // A substitute is only offered if the user could actually eat it.
        // swapIngredient() itself stays diet- and allergy-agnostic; the
        // route hands it only candidates that already pass both checks.
        const safeRows = (subRows ?? []).filter((r) => {
          const sub = r.substitute as unknown as SubstituteRow | null;
          if (!sub) return false;
          const allergen = firstAllergyMatch(ctx.allergies, {
            allergens: sub.allergens ?? [],
            containsDairy: sub.contains_dairy === true,
            containsEgg: sub.contains_egg === true,
          });
          if (allergen) return false;
          return !conflictsWithDiet(ctx.diet, { isVegetarian: sub.is_vegetarian, isVegan: sub.is_vegan });
        });

        answer = swapIngredient({
          originalName: original.name,
          candidates: safeRows.map((r) => ({
            substituteName: (r.substitute as unknown as SubstituteRow).name,
            ratio: Number(r.ratio),
            reason: r.reason as SubstituteCandidate['reason'],
            note: (r.note as string | null) ?? null,
          })),
        });
        break;
      }

      case 'time_boxed_workout': {
        const minutes = intent.minutesAvailable ?? 15;
        const [{ data: workoutRows }, { data: flagRows }, { data: lifestyle }] = await Promise.all([
          supabase
            .from('workouts')
            .select(
              'name, focus, minutes, equipment, workout_exercises(exercise:exercise_id(impact_level, apartment_friendly, contraindications))',
            )
            .lte('minutes', minutes)
            .order('minutes', { ascending: false })
            .limit(20),
          supabase
            .from('safety_flags')
            .select('code, severity, reason, guidance, restricts')
            .eq('user_id', userId)
            .is('resolved_at', null),
          // Same columns next-step.ts reads for recommendSession(), so the
          // coach and the Today screen filter on the same facts.
          supabase
            .from('lifestyle')
            .select('equipment, injuries, avoid_jumping')
            .eq('user_id', userId)
            .maybeSingle(),
        ]);

        type ExerciseRow = { impact_level: Impact; apartment_friendly: boolean; contraindications: string[] | null };
        const IMPACT_ORDER: Impact[] = ['none', 'low', 'moderate', 'high'];
        answer = timeBoxedWorkout({
          minutesAvailable: minutes,
          restrictions: restrictionsFrom((flagRows ?? []) as SafetyFlag[]),
          userEquipment: (lifestyle?.equipment as string | null) ?? 'none',
          userInjuries: (lifestyle?.injuries as string[] | null) ?? [],
          avoidJumping: lifestyle?.avoid_jumping === true,
          candidates: (workoutRows ?? []).map((w) => {
            const exercises = ((w.workout_exercises ?? []) as unknown as { exercise: ExerciseRow | null }[])
              .map((we) => we.exercise)
              .filter((e): e is ExerciseRow => e !== null);
            return {
              name: w.name as string,
              minutes: w.minutes as number,
              focus: w.focus as string,
              // A session is as high-impact as its hardest exercise.
              impactLevel: exercises.reduce<Impact>(
                (max, e) =>
                  IMPACT_ORDER.indexOf(e.impact_level) > IMPACT_ORDER.indexOf(max) ? e.impact_level : max,
                'none',
              ),
              apartmentFriendly: exercises.every((e) => e.apartment_friendly !== false),
              equipment: (w.equipment as string | null) ?? 'none',
              contraindications: Array.from(new Set(exercises.flatMap((e) => e.contraindications ?? []))),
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
        // Ordered so the pool is reproducible rather than heap order, with a
        // limit well above the size of the public food table so the order
        // does not quietly truncate the alphabet. Categories and states that
        // are not a meal on their own are excluded here - see eat-now-pool.ts
        // for the list and the reasoning.
        let query = supabase
          .from('foods')
          .select(
            'name, kcal_per_100g, protein_per_100g, default_serving_g, typical_cost_per_100g, allergens, contains_dairy, contains_egg, is_vegetarian, is_vegan, food_state, category',
          )
          .eq('is_public', true)
          .not('food_state', 'in', `(${EAT_NOW_EXCLUDED_STATES.join(',')})`)
          .not('category', 'in', `(${EAT_NOW_EXCLUDED_CATEGORIES.join(',')})`)
          .order('name', { ascending: true })
          .limit(200);
        if (ctx.diet === 'vegan') query = query.eq('is_vegan', true);
        // Every pattern that excludes meat is held to at least is_vegetarian.
        // That is stricter than eggetarian or pescatarian need (egg and fish
        // dishes drop out too) and looser than Jain (onion, garlic and root
        // vegetables are not modelled), but it never suggests meat to
        // someone who does not eat it.
        else if (['vegetarian', 'eggetarian', 'pescatarian', 'jain'].includes(ctx.diet)) {
          query = query.eq('is_vegetarian', true);
        }
        const { data: foodRows } = await query;

        const candidates = eatNowPool((foodRows ?? []) as EatNowRow[], {
          allergies: ctx.allergies,
          dislikes: ctx.dislikes,
        });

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

  return NextResponse.json(finalizeCoachResponse(reply, answer));
}
