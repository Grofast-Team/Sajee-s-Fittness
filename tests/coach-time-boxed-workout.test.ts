import { describe, expect, it } from 'vitest';
import { CAPABILITIES } from '@/lib/engines/safety';
import { timeBoxedWorkout, type TimeBoxedWorkoutInput, type WorkoutCandidate } from '@/lib/coach/time-boxed-workout';

const candidate = (over: Partial<WorkoutCandidate> = {}): WorkoutCandidate => ({
  name: 'Home full body A',
  minutes: 15,
  focus: 'full body',
  impactLevel: 'none',
  apartmentFriendly: true,
  equipment: 'none',
  contraindications: [],
  ...over,
});

/** The fields every call needs but most tests do not care about. */
const run = (over: Partial<TimeBoxedWorkoutInput> & Pick<TimeBoxedWorkoutInput, 'candidates'>) =>
  timeBoxedWorkout({
    minutesAvailable: 15,
    restrictions: new Set(),
    userEquipment: 'none',
    userInjuries: [],
    ...over,
  });

describe('timeBoxedWorkout', () => {
  it('picks a candidate that fits the time given', () => {
    const answer = run({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Too long', minutes: 30 }), candidate({ name: 'Fits', minutes: 15 })],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Fits');
  });

  it('excludes high-impact work when a safety flag restricts high intensity, even if it is the only fit', () => {
    const answer = run({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Jump squats circuit', impactLevel: 'high' })],
      restrictions: new Set([CAPABILITIES.HIGH_INTENSITY]),
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('excludes moderate-impact work too under that restriction - only none/low stay, as recommendSession does', () => {
    const answer = run({
      minutesAvailable: 15,
      candidates: [
        candidate({ name: 'Moderate circuit', impactLevel: 'moderate', minutes: 15 }),
        candidate({ name: 'Gentle walk', impactLevel: 'low', minutes: 10 }),
      ],
      restrictions: new Set([CAPABILITIES.HIGH_INTENSITY]),
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Gentle walk');
  });

  it('answers unavailable when a moderate-impact session is the only fit under the restriction', () => {
    const answer = run({
      candidates: [candidate({ name: 'Moderate circuit', impactLevel: 'moderate' })],
      restrictions: new Set([CAPABILITIES.HIGH_INTENSITY]),
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('allows high-impact work when nothing restricts it', () => {
    const answer = run({
      minutesAvailable: 15,
      candidates: [candidate({ name: 'Jump squats circuit', impactLevel: 'high' })],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
  });

  it('never offers a session needing equipment the user does not have', () => {
    const answer = run({
      minutesAvailable: 30,
      userEquipment: 'none',
      candidates: [
        candidate({ name: 'Dumbbell full body', minutes: 30, equipment: 'dumbbells' }),
        candidate({ name: 'Home full body A', minutes: 15, equipment: 'none' }),
      ],
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Home full body A');
  });

  it('lets richer equipment cover a bodyweight session, but not the reverse', () => {
    const gym = run({
      minutesAvailable: 30,
      userEquipment: 'full_gym',
      candidates: [candidate({ name: 'Home full body A', equipment: 'none' })],
    });
    expect(gym.kind).toBe('workout');

    const bands = run({
      minutesAvailable: 30,
      userEquipment: 'bands',
      candidates: [candidate({ name: 'Dumbbell full body', equipment: 'dumbbells' })],
    });
    expect(bands.kind).toBe('unavailable');
  });

  it('excludes a session whose contraindications match an injury, case-insensitively', () => {
    const answer = run({
      minutesAvailable: 30,
      userInjuries: ['Knee_Injury'],
      candidates: [
        candidate({ name: 'Lunge circuit', minutes: 20, contraindications: ['knee_injury'] }),
        candidate({ name: 'Upper body', minutes: 15, contraindications: ['shoulder_injury'] }),
      ],
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Upper body');
  });

  it('answers unavailable when every fitting session is contraindicated', () => {
    const answer = run({
      userInjuries: ['knee_injury'],
      candidates: [candidate({ contraindications: ['knee_injury'] })],
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('treats avoid-jumping as a hard filter on non-apartment-friendly sessions', () => {
    const answer = run({
      avoidJumping: true,
      candidates: [candidate({ name: 'Needs a yard', apartmentFriendly: false })],
    });
    expect(answer.kind).toBe('unavailable');
  });

  it('prefers an apartment-friendly option over an equally-fitting one that is not', () => {
    const answer = run({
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
    const answer = run({
      minutesAvailable: 20,
      candidates: [candidate({ name: 'Shorter', minutes: 10 }), candidate({ name: 'Longer', minutes: 20 })],
      restrictions: new Set(),
    });
    expect(answer.kind).toBe('workout');
    if (answer.kind === 'workout') expect(answer.name).toBe('Longer');
  });

  it('answers honestly when nothing fits', () => {
    const answer = run({ minutesAvailable: 5, candidates: [], restrictions: new Set() });
    expect(answer.kind).toBe('unavailable');
  });
});
