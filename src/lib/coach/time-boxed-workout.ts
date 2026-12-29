import { CAPABILITIES } from '@/lib/engines/safety';
import { EQUIPMENT_IMPLIES, type Equipment } from '@/lib/engines/video-recommendation';
import type { CoachAnswer } from './types';

export interface WorkoutCandidate {
  name: string;
  minutes: number;
  focus: string;
  hasHighImpact: boolean;
  apartmentFriendly: boolean;
  /** What the workout needs. Absent means bodyweight. */
  equipment?: Equipment;
}

export interface TimeBoxedWorkoutInput {
  minutesAvailable: number;
  candidates: WorkoutCandidate[];
  /** From restrictionsFrom() over this user's open safety_flags rows. */
  restrictions: Set<string>;
  /** lifestyle.equipment. Absent means no equipment filter is applied. */
  userEquipment?: Equipment;
  /** lifestyle.avoid_jumping - shared floors and thin walls. */
  avoidJumping?: boolean;
}

/**
 * "I only have 15 minutes" must never trade safety for fitting the clock -
 * a high-impact suggestion for someone with a HIGH_INTENSITY restriction is
 * excluded outright, even when it is the only candidate that fits the time
 * given (design spec: "the exact failure that metadata was added to
 * prevent"). Equipment the person does not have is excluded the same way.
 * Apartment-friendliness is a hard filter when they asked to avoid jumping
 * at onboarding - the same rule recommendSession() applies - and otherwise
 * a soft preference among safe candidates.
 */
export function timeBoxedWorkout(input: TimeBoxedWorkoutInput): CoachAnswer {
  const highIntensityRestricted = input.restrictions.has(CAPABILITIES.HIGH_INTENSITY);
  const usable = input.userEquipment ? new Set(EQUIPMENT_IMPLIES[input.userEquipment]) : null;

  const eligible = input.candidates.filter(
    (c) =>
      c.minutes <= input.minutesAvailable &&
      !(highIntensityRestricted && c.hasHighImpact) &&
      (usable === null || usable.has(c.equipment ?? 'none')) &&
      !(input.avoidJumping && !c.apartmentFriendly),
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
