import { describe, expect, it } from 'vitest';
import { whatToEatNow, type FoodCandidate } from '@/lib/coach/what-to-eat-now';

const idli: FoodCandidate = {
  name: 'Idli',
  kcalPer100g: 128,
  proteinPer100g: 3.4,
  defaultServingG: 40,
  typicalCostPer100g: 2.5,
};
const curdRice: FoodCandidate = {
  name: 'Curd rice',
  kcalPer100g: 120,
  proteinPer100g: 3.5,
  defaultServingG: 200,
  typicalCostPer100g: 3.0,
};

describe('whatToEatNow', () => {
  it('returns distinct cheapest and best-fit options when they differ', () => {
    const answer = whatToEatNow({ candidates: [idli, curdRice], remainingKcal: 900, remainingProteinG: 7 });
    expect(answer.kind).toBe('food_options');
    if (answer.kind === 'food_options') {
      expect(answer.options).toHaveLength(2);
      const kinds = answer.options.map((o) => o.matchedOn).sort();
      expect(kinds).toEqual(['best_fit', 'cheapest']);
    }
  });

  it('dedupes to one option when the same food wins on both dimensions', () => {
    const onlyFood: FoodCandidate = { ...idli };
    const answer = whatToEatNow({ candidates: [onlyFood], remainingKcal: 900, remainingProteinG: 3.4 });
    expect(answer.kind).toBe('food_options');
    if (answer.kind === 'food_options') expect(answer.options).toHaveLength(1);
  });

  it('falls back to the full pool rather than going empty when nothing fits the remaining kcal', () => {
    const answer = whatToEatNow({ candidates: [idli], remainingKcal: 10, remainingProteinG: 3.4 });
    expect(answer.kind).toBe('food_options');
  });

  it('answers honestly when there are no candidates at all', () => {
    const answer = whatToEatNow({ candidates: [], remainingKcal: 900, remainingProteinG: 30 });
    expect(answer.kind).toBe('unavailable');
  });

  it('says plainly that cooking time and daily budget are not accounted for', () => {
    const answer = whatToEatNow({ candidates: [idli, curdRice], remainingKcal: 900, remainingProteinG: 7 });
    expect(answer.kind).toBe('food_options');
    if (answer.kind === 'food_options') {
      expect(answer.note).toMatch(/cooking time|budget/i);
    }
  });
});
