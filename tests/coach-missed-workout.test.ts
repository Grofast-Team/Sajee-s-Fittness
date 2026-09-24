import { describe, expect, it } from 'vitest';
import { countTrailingMissedDays } from '@/lib/engines/adherence';
import { missedWorkoutAnswer } from '@/lib/coach/missed-workout';

describe('countTrailingMissedDays', () => {
  it('counts a run of skipped days ending today', () => {
    const rows = [
      { planDate: '2026-09-24', status: 'skipped' },
      { planDate: '2026-09-23', status: 'skipped' },
      { planDate: '2026-09-22', status: 'completed' },
    ];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(2);
  });

  it('stops counting at the first completed day', () => {
    const rows = [
      { planDate: '2026-09-24', status: 'completed' },
      { planDate: '2026-09-23', status: 'skipped' },
    ];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(0);
  });

  it('treats a moved session the same as a skipped one', () => {
    const rows = [{ planDate: '2026-09-24', status: 'moved' }];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(1);
  });

  it('stops at a day with no planned session at all', () => {
    const rows = [{ planDate: '2026-09-24', status: 'skipped' }];
    expect(countTrailingMissedDays(rows, '2026-09-24')).toBe(1);
    // 2026-09-23 has no row - the gap ends the streak rather than being
    // treated as an implicit miss.
  });

  it('returns 0 when there is nothing recorded for today', () => {
    expect(countTrailingMissedDays([], '2026-09-24')).toBe(0);
  });
});

describe('missedWorkoutAnswer', () => {
  it('wraps recoveryPlan() into a recovery CoachAnswer', () => {
    const answer = missedWorkoutAnswer(0);
    expect(answer.kind).toBe('recovery');
    if (answer.kind === 'recovery') {
      expect(answer.headline).toBe('One day off plan. That is genuinely fine.');
      expect(answer.steps.length).toBeGreaterThan(0);
    }
  });
});
