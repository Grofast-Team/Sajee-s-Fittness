import { recoveryPlan } from '@/lib/engines/adherence';
import type { CoachAnswer } from './types';

export function missedWorkoutAnswer(missedDays: number): CoachAnswer {
  const plan = recoveryPlan(missedDays);
  return { kind: 'recovery', headline: plan.headline, steps: plan.steps, ask: plan.ask };
}
