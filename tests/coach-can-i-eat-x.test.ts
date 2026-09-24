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
    isVegetarian: true,
    isVegan: false,
  },
  remainingKcal: 900,
  userAllergies: [],
  userDiet: 'non_vegetarian',
};

const chickenBiryani: CanIEatXInput['food'] = {
  name: 'Chicken biryani',
  kcalPer100g: 180,
  proteinPer100g: 8,
  defaultServingG: 250,
  allergens: ['dairy'],
  containsDairy: true,
  containsEgg: false,
  isVegetarian: false,
  isVegan: false,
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

  it('flags a diet conflict for a vegetarian asking about a non-vegetarian food', () => {
    const answer = canIEatX({ ...base, food: chickenBiryani, userDiet: 'vegetarian' });
    expect(answer).toEqual({ kind: 'diet_conflict', food: 'Chicken biryani', diet: 'vegetarian' });
  });

  it('flags a diet conflict for a vegan asking about a vegetarian but not vegan food', () => {
    const answer = canIEatX({ ...base, userDiet: 'vegan' });
    expect(answer).toEqual({ kind: 'diet_conflict', food: 'Masala dosa', diet: 'vegan' });
  });

  it('does not flag a diet conflict when the food suits the diet', () => {
    expect(canIEatX({ ...base, userDiet: 'vegetarian' }).kind).toBe('single_food');
    expect(canIEatX({ ...base, food: chickenBiryani, userDiet: 'non_vegetarian' }).kind).toBe('single_food');
  });

  it('reports the allergy, not the diet, when a food conflicts on both', () => {
    const answer = canIEatX({ ...base, food: chickenBiryani, userDiet: 'vegetarian', userAllergies: ['milk'] });
    expect(answer.kind).toBe('allergy_conflict');
  });
});
