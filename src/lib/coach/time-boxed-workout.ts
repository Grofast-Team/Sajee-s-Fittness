import { CAPABILITIES } from '@/lib/engines/safety';
import { EQUIPMENT_IMPLIES, type Equipment, type Impact } from '@/lib/engines/video-recommendation';
import type { CoachAnswer } from './types';

export interface WorkoutCandidate {
  name: string;
  minutes: number;
  focus: string;
  /** The highest impact level of any exercise in the session. */
  impactLevel: Impact;
  apartmentFriendly: boolean;
  /** workouts.equipment - what the session needs. */
  equipment: string;
  /** Union of every exercise's contraindications in the session. */
  contraindications: string[];
}

export interface TimeBoxedWorkoutInput {
  minutesAvailable: number;
  candidates: WorkoutCandidate[];
  /** From restrictionsFrom() over this user's open safety_flags rows. */
  restrictions: Set<string>;
  /** lifestyle.equipment - what the user actually has. */
  userEquipment: string;
  /** lifestyle.injuries. */
  userInjuries: string[];
  /** lifestyle.avoid_jumping - upstairs flat, thin floors. */
  avoidJumping?: boolean;
}

/**
 * "I only have 15 minutes" must never trade safety for fitting the clock.
 *
 * The hard filters mirror recommendSession() in
 * src/lib/engines/video-recommendation.ts exactly, because this is the same
 * decision made from a different screen and the two must not disagree:
 * - contraindications matched case-insensitively against the user's injuries;
 * - a HIGH_INTENSITY restriction keeps only none/low impact work (not merely
 *   "not high"), even when that leaves nothing that fits the time given
 *   (design spec: "the exact failure that metadata was added to prevent");
 * - avoid-jumping excludes anything not apartment-friendly;
 * - equipment via the shared EQUIPMENT_IMPLIES table.
 *
 * Without avoid-jumping set, apartment-friendliness is a soft preference, not
 * a hard exclusion, since most of this audience is at home but not all of it.
 */
export function timeBoxedWorkout(input: TimeBoxedWorkoutInput): CoachAnswer {
  const highIntensityRestricted = input.restrictions.has(CAPABILITIES.HIGH_INTENSITY);
  const injuries = new Set(input.userInjuries.map((i) => i.toLowerCase().trim()));
  const usable = new Set<string>(EQUIPMENT_IMPLIES[input.userEquipment as Equipment] ?? ['none']);

  const eligible = input.candidates.filter(
    (c) =>
      c.minutes <= input.minutesAvailable &&
      !c.contraindications.some((x) => injuries.has(x.toLowerCase())) &&
      !(highIntensityRestricted && c.impactLevel !== 'none' && c.impactLevel !== 'low') &&
      !(input.avoidJumping && !c.apartmentFriendly) &&
      usable.has(c.equipment),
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
