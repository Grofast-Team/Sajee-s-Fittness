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
export async function getCoachContext(): Promise<CoachContext & { isSample: boolean }> {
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
    // getDayView() hands back the sample profile to a signed-in user with no
    // active plan. The route refuses on this flag rather than letting the
    // coach answer from sample numbers and a sample allergy list.
    isSample: day.isSample,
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
