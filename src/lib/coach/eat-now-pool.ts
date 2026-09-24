import { firstAllergyMatch } from './allergy-match';
import type { FoodCandidate } from './what-to-eat-now';

/**
 * Which foods the route may hand whatToEatNow() at all.
 *
 * whatToEatNow() ranks whatever it is given; this module decides what it is
 * given. Two halves: the category/state exclusions are applied in the
 * route's query (so they do not eat into its row limit), and the per-user
 * allergy and dislike filters run here over the rows that come back.
 *
 * Excluded categories, from the seeded taxonomy in foods.category:
 * - fat: cooking oil and ghee are ingredients, not something to eat now -
 *   and at a few rupees per serving they would otherwise win "cheapest".
 * - condiment: coconut chutney is a side, never a meal on its own.
 * - beverage: tea, coffee and cola are drinks; the question is what to eat.
 * Excluded food_state values:
 * - raw and dry: raw rice, raw dal and atta need cooking first, and their
 *   per-100 g figures describe the uncooked weight, not a plate of food.
 */
export const EAT_NOW_EXCLUDED_CATEGORIES = ['fat', 'condiment', 'beverage'] as const;
export const EAT_NOW_EXCLUDED_STATES = ['raw', 'dry'] as const;

export interface EatNowRow {
  name: string;
  kcal_per_100g: number | string;
  protein_per_100g: number | string;
  default_serving_g: number | string | null;
  typical_cost_per_100g: number | string | null;
  allergens: string[] | null;
  contains_dairy: boolean | null;
  contains_egg: boolean | null;
}

export function eatNowPool(
  rows: EatNowRow[],
  user: { allergies: string[]; dislikes: string[] },
): FoodCandidate[] {
  const dislikes = user.dislikes.map((d) => d.trim().toLowerCase()).filter((d) => d.length > 0);

  return rows
    .filter(
      (f) =>
        firstAllergyMatch(user.allergies, {
          allergens: f.allergens ?? [],
          containsDairy: f.contains_dairy === true,
          containsEgg: f.contains_egg === true,
        }) === null,
    )
    .filter((f) => {
      const name = f.name.toLowerCase();
      return !dislikes.some((d) => name.includes(d));
    })
    .map((f) => ({
      name: f.name,
      kcalPer100g: Number(f.kcal_per_100g),
      proteinPer100g: Number(f.protein_per_100g),
      defaultServingG: f.default_serving_g == null ? null : Number(f.default_serving_g),
      typicalCostPer100g: f.typical_cost_per_100g == null ? null : Number(f.typical_cost_per_100g),
    }));
}
