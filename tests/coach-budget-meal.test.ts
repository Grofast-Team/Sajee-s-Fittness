import { describe, expect, it } from 'vitest';
import { budgetMealAnswer } from '@/lib/coach/budget-meal';

describe('budgetMealAnswer', () => {
  it('is honestly unavailable rather than a computed price', () => {
    const answer = budgetMealAnswer();
    expect(answer.kind).toBe('unavailable');
    if (answer.kind === 'unavailable') expect(answer.reason.length).toBeGreaterThan(10);
  });
});
