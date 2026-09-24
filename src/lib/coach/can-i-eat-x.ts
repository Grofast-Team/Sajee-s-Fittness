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
    isVegetarian: boolean;
    isVegan: boolean;
  };
  remainingKcal: number;
  userAllergies: string[];
  /** food_profile.diet, e.g. 'vegetarian', 'vegan', 'non_vegetarian'. */
  userDiet: string;
}

/**
 * Does this food break the user's diet pattern?
 *
 * Only the patterns foods has a column for are checked: vegetarian and
 * jain need is_vegetarian, vegan needs is_vegan. eggetarian, pescatarian
 * and the rest cannot be judged from these two flags alone, so they are
 * never reported as a conflict rather than guessed at.
 */
export function conflictsWithDiet(diet: string, food: { isVegetarian: boolean; isVegan: boolean }): boolean {
  if (diet === 'vegan') return !food.isVegan;
  if (diet === 'vegetarian' || diet === 'jain') return !food.isVegetarian;
  return false;
}

/**
 * "Can I eat X?" is always yes on calorie grounds (COACH_SYSTEM), followed by
 * the portion and whether it fits what is left today. The two exceptions are
 * things the user told this app about themselves: an allergy match returns
 * allergy_conflict, and a food that breaks their diet pattern (chicken
 * biryani for a vegetarian) returns diet_conflict. A food that is both
 * reports the allergy, since that is the one that can hurt them.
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
  if (conflictsWithDiet(input.userDiet, input.food)) {
    return { kind: 'diet_conflict', food: input.food.name, diet: input.userDiet };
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
