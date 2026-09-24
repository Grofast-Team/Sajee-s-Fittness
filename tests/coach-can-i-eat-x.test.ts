import { describe, expect, it } from 'vitest';
import { canIEatX, type CanIEatXInput } from '@/lib/coach/can-i-eat-x';

const base: CanIEatXInput = {
  food: {
    name: 'Masala dosa',
    kcalPer100g: 190,
    proteinPer100g: 4.2,
    defaultServingG: 150,
    allergens: ['dairy'],
    containsDairy: true,
    containsEgg: false,
  },
  remainingKcal: 900,
  userAllergies: [],
};

describe('canIEatX', () => {
  it('is always yes when there is no allergy conflict, and says whether it fits', () => {
    const answer = canIEatX(base);
    expect(answer.kind).toBe('single_food');
    if (answer.kind === 'single_food') {
      expect(answer.name).toBe('Masala dosa');
      expect(answer.grams).toBe(150);
      expect(answer.kcal).toBe(285);
      expect(answer.proteinG).toBe(6.3);
      expect(answer.fitsRemaining).toBe(true);
    }
  });

  it('still says yes, but marks fitsRemaining false, when it exceeds what is left', () => {
    const answer = canIEatX({ ...base, remainingKcal: 100 });
    expect(answer.kind).toBe('single_food');
    if (answer.kind === 'single_food') expect(answer.fitsRemaining).toBe(false);
  });

  it('falls back to a 100 g serving when the food has no default serving size', () => {
    const answer = canIEatX({ ...base, food: { ...base.food, defaultServingG: null } });
    expect(answer.kind).toBe('single_food');
    if (answer.kind === 'single_food') {
      expect(answer.grams).toBe(100);
      expect(answer.kcal).toBe(190);
    }
  });

  it('flags an allergy conflict instead of a plain yes, case-insensitively', () => {
    const answer = canIEatX({ ...base, userAllergies: ['Dairy'] });
    expect(answer.kind).toBe('allergy_conflict');
    if (answer.kind === 'allergy_conflict') {
      expect(answer.food).toBe('Masala dosa');
      expect(answer.allergen).toBe('dairy');
    }
  });

  it('does not flag a conflict for an allergy the food does not contain', () => {
    const answer = canIEatX({ ...base, userAllergies: ['peanut'] });
    expect(answer.kind).toBe('single_food');
  });

  it('catches dairy through contains_dairy when the allergens array is empty (the seeded masala dosa row)', () => {
    const answer = canIEatX({
      ...base,
      food: { ...base.food, allergens: [], containsDairy: true },
      userAllergies: ['milk'],
    });
    expect(answer.kind).toBe('allergy_conflict');
    if (answer.kind === 'allergy_conflict') expect(answer.allergen).toBe('dairy');
  });

  it('catches a plural the user typed ("eggs") against the singular tag', () => {
    const answer = canIEatX({
      ...base,
      food: { ...base.food, name: 'Egg, boiled', allergens: ['egg'], containsDairy: false, containsEgg: true },
      userAllergies: ['eggs'],
    });
    expect(answer.kind).toBe('allergy_conflict');
    if (answer.kind === 'allergy_conflict') {
      expect(answer.food).toBe('Egg, boiled');
      expect(answer.allergen).toBe('egg');
    }
  });
});
