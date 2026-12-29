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
