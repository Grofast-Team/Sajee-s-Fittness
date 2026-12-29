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

  it('excludes a workout that needs equipment the user does not have', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Dumbbell circuit', equipment: 'dumbbells' })],
      restrictions: new Set(),
      userEquipment: 'none',
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('allows a bodyweight workout for someone with more equipment', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Bodyweight', equipment: 'none' })],
      restrictions: new Set(),
      userEquipment: 'full_gym',
    });
    expect(answer.kind).toBe('workout');
  });

  it('treats apartment-friendliness as a hard filter when the user asked to avoid jumping', () => {
    const answer = timeBoxedWorkout({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Needs a yard', apartmentFriendly: false })],
      restrictions: new Set(),
      avoidJumping: true,
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('answers honestly when nothing fits', () => {
    const answer = timeBoxedWorkout({ minutesAvailable: 5, candidates: [], restrictions: new Set() });
    expect(answer.kind).toBe('unavailable');
  });
});
