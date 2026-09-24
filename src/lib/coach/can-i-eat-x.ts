import { matchesAllergy } from './allergy-match';
import type { CoachAnswer } from './types';

export interface CanIEatXInput {
  food: {
    name: string;
    kcalPer100g: number;
    proteinPer100g: number;
    defaultServingG: number | null;
    allergens: string[];
    /** foods.contains_dairy / contains_egg - set on some rows whose
     *  allergens array is empty, so both are checked (see allergy-match.ts). */
    containsDairy: boolean;
    containsEgg: boolean;
  };
  remainingKcal: number;
  userAllergies: string[];
}

/**
 * "Can I eat X?" is always yes on calorie and diet grounds (COACH_SYSTEM),
 * followed by the portion and whether it fits what is left today. The one
 * exception this handler makes is a genuine allergy match: recommending a
 * food someone is allergic to is not an encouraging "yes", it is a wrong
 * answer, so that case returns a distinct allergy_conflict variant instead.
 */
export function canIEatX(input: CanIEatXInput): CoachAnswer {
  let hit: string | null = null;
  for (const mine of input.userAllergies) {
    hit = matchesAllergy(mine, input.food);
    if (hit) break;
  }
  if (hit) {
    return { kind: 'allergy_conflict', food: input.food.name, allergen: hit };
  }

  const grams = input.food.defaultServingG ?? 100;
  const kcal = Math.round((input.food.kcalPer100g * grams) / 100);
  const proteinG = Math.round(((input.food.proteinPer100g * grams) / 100) * 10) / 10;

  return {
    kind: 'single_food',
    name: input.food.name,
    grams,
    kcal,
    proteinG,
    fitsRemaining: kcal <= input.remainingKcal,
    pairing: null,
  };
}
