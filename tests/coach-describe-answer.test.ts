import { describe, expect, it } from 'vitest';
import { describeCoachAnswer } from '@/lib/coach/describe-answer';
import type { CoachAnswer } from '@/lib/coach/types';

describe('describeCoachAnswer', () => {
  it('states the food, portion and whether it fits, for single_food', () => {
    const text = describeCoachAnswer({
      kind: 'single_food',
      name: 'Masala dosa',
      grams: 150,
      kcal: 285,
      proteinG: 6.3,
      fitsRemaining: true,
      pairing: null,
    });
    expect(text).toContain('Masala dosa');
    expect(text).toContain('150 g');
    expect(text).toContain('285 kcal');
    expect(text).toMatch(/fits/i);
  });

  it('warns plainly about an allergen match, for allergy_conflict', () => {
    const text = describeCoachAnswer({ kind: 'allergy_conflict', food: 'Masala dosa', allergen: 'dairy' });
    expect(text).toContain('Masala dosa');
    expect(text).toContain('dairy');
    expect(text).toMatch(/do not recommend/i);
  });

  it('states the diet mismatch plainly, for diet_conflict', () => {
    const text = describeCoachAnswer({ kind: 'diet_conflict', food: 'Chicken biryani', diet: 'vegetarian' });
    expect(text).toContain('Chicken biryani');
    expect(text).toContain('vegetarian');
    expect(text).toMatch(/do not recommend/i);
  });

  it('lists every option and the note, for food_options', () => {
    const text = describeCoachAnswer({
      kind: 'food_options',
      options: [
        { name: 'Idli', grams: 40, kcal: 51, proteinG: 1.4, costRupees: 1, matchedOn: 'cheapest' },
        { name: 'Curd rice', grams: 200, kcal: 240, proteinG: 7, costRupees: 6, matchedOn: 'best_fit' },
      ],
      note: 'Ranked on protein fit and cost.',
    });
    expect(text).toContain('Idli');
    expect(text).toContain('Curd rice');
    expect(text).toContain('Ranked on protein fit and cost.');
  });

  it('states the swap and ratio, for substitution', () => {
    const text = describeCoachAnswer({
      kind: 'substitution',
      original: 'egg',
      substitute: 'soya chunks',
      ratio: 0.5,
      note: 'Use about half the weight.',
    });
    expect(text).toContain('egg');
    expect(text).toContain('soya chunks');
    expect(text).toContain('0.5');
  });

  it('states name, minutes and focus, for workout', () => {
    const text = describeCoachAnswer({ kind: 'workout', name: 'Home full body A', minutes: 15, focus: 'full body' });
    expect(text).toContain('Home full body A');
    expect(text).toContain('15 minutes');
  });

  it('states headline and steps, for recovery', () => {
    const text = describeCoachAnswer({
      kind: 'recovery',
      headline: 'One day off plan. That is genuinely fine.',
      steps: ['Go back to your normal plan at the next meal.'],
      ask: null,
    });
    expect(text).toContain('One day off plan');
    expect(text).toContain('Go back to your normal plan');
  });

  it('states the reason plainly, for unavailable', () => {
    const text = describeCoachAnswer({ kind: 'unavailable', reason: 'We do not have that yet.' });
    expect(text).toBe('We do not have that yet.');
  });
});
