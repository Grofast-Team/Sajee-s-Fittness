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
import { findAllergenConflict } from '@/lib/coach/allergens';
import { canIEatX } from '@/lib/coach/can-i-eat-x';
import { swapIngredient, type SubstituteCandidate } from '@/lib/coach/swap-ingredient';
import { timeBoxedWorkout } from '@/lib/coach/time-boxed-workout';
import { missedWorkoutAnswer } from '@/lib/coach/missed-workout';
import { whatToEatNow } from '@/lib/coach/what-to-eat-now';
import { budgetMealAnswer } from '@/lib/coach/budget-meal';
import type { CoachAnswer } from '@/lib/coach/types';
import { countTrailingMissedDays } from '@/lib/engines/adherence';
import { restrictionsFrom, type SafetyFlag } from '@/lib/engines/safety';
import type { Equipment } from '@/lib/engines/video-recommendation';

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

interface AllergenFields {
  allergens: string[] | null;
  contains_egg: boolean | null;
  contains_dairy: boolean | null;
}

/**
 * A food's allergen tags, including the two it records as booleans rather
 * than tags - a dish can have contains_egg set and an empty allergens array,
 * and an egg allergy has to catch it either way.
 */
function allergenTags(food: AllergenFields): string[] {
  const tags = [...(food.allergens ?? [])];
  if (food.contains_egg) tags.push('egg');
  if (food.contains_dairy) tags.push('dairy');
  return tags;
}

async function findFood(supabase: Supabase, name: string): Promise<FoodRow | null> {
  const { data: matches } = await supabase.rpc('search_foods', { q: name, max_results: 1 });
  const id = (matches as { id: string }[] | null)?.[0]?.id;
  if (!id) return null;

  const { data } = await supabase
    .from('foods')
    .select('id, name, kcal_per_100g, protein_per_100g, default_serving_g, allergens, contains_egg, contains_dairy')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;

  return { ...(data as FoodRow), allergens: allergenTags(data as AllergenFields) };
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
  if (ctx.isSample) {
    return NextResponse.json(
      { error: 'needs_plan', message: 'Finish setting up your plan first, so the coach can answer from your own numbers.' },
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
          .select('ratio, reason, note, substitute:substitute_id(name, allergens, contains_egg, contains_dairy)')
          .eq('food_id', original.id);
        type SubstituteRow = { name: string } & AllergenFields;
        answer = swapIngredient({
          originalName: original.name,
          candidates: (subRows ?? [])
            .map((r) => ({ row: r, substitute: r.substitute as unknown as SubstituteRow | null }))
            // Onboarding promises allergies are removed "from every
            // substitution we offer" - a swap into an allergen is dropped
            // before the handler ever sees it.
            .filter(({ substitute }) => !substitute || !findAllergenConflict(allergenTags(substitute), ctx.allergies))
            .map(({ row, substitute }) => ({
              substituteName: substitute?.name ?? 'an alternative',
              ratio: Number(row.ratio),
              reason: row.reason as SubstituteCandidate['reason'],
              note: (row.note as string | null) ?? null,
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
              'name, focus, minutes, equipment, workout_exercises(exercise:exercise_id(impact_level, apartment_friendly))',
            )
            .lte('minutes', minutes)
            .order('minutes', { ascending: false })
            .limit(20),
          supabase
            .from('safety_flags')
            .select('code, severity, reason, guidance, restricts')
            .eq('user_id', userId)
            .is('resolved_at', null),
          supabase.from('lifestyle').select('equipment, avoid_jumping').eq('user_id', userId).maybeSingle(),
        ]);

        type ExerciseRow = { impact_level: string; apartment_friendly: boolean };
        answer = timeBoxedWorkout({
          minutesAvailable: minutes,
          restrictions: restrictionsFrom((flagRows ?? []) as SafetyFlag[]),
          userEquipment: ((lifestyle?.equipment as Equipment | undefined) ?? 'none'),
          avoidJumping: (lifestyle?.avoid_jumping as boolean | undefined) ?? false,
          candidates: (workoutRows ?? []).map((w) => {
            const exercises = ((w.workout_exercises ?? []) as unknown as { exercise: ExerciseRow | null }[])
              .map((we) => we.exercise)
              .filter((e): e is ExerciseRow => e !== null);
            return {
              name: w.name as string,
              minutes: w.minutes as number,
              focus: w.focus as string,
              equipment: w.equipment as Equipment,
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
            'name, kcal_per_100g, protein_per_100g, default_serving_g, typical_cost_per_100g, allergens, contains_egg, contains_dairy, is_vegetarian, is_vegan, food_state',
          )
          .eq('is_public', true)
          .neq('food_state', 'raw')
          .limit(40);
        // Every pattern that excludes meat is held to at least is_vegetarian.
        // That is stricter than eggetarian or pescatarian need (egg and fish
        // dishes drop out too) and looser than Jain (onion, garlic and root
        // vegetables are not modelled), but it never suggests meat to
        // someone who does not eat it.
        if (ctx.diet === 'vegan') query = query.eq('is_vegan', true);
        else if (['vegetarian', 'eggetarian', 'pescatarian', 'jain'].includes(ctx.diet)) {
          query = query.eq('is_vegetarian', true);
        }
        const { data: foodRows } = await query;

        const candidates = (foodRows ?? [])
          .filter((f) => !findAllergenConflict(allergenTags(f as AllergenFields), ctx.allergies))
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
