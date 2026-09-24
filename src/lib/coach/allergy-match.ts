/**
 * Matching a user's free-text allergy against a food.
 *
 * The two sides speak different languages. What a user declares at
 * onboarding is free text, only trimmed and lowercased (onboarding-steps.ts's
 * toList) - "eggs", "milk", "peanut". foods.allergens uses a fixed
 * vocabulary - dairy, gluten, peanuts, egg, soy, fish, nuts. An exact string
 * comparison between the two misses the most ordinary input there is, which
 * for an allergy check means answering "yes" to something the user told us
 * they cannot eat. Both sides are therefore normalised through the same
 * synonym map before comparing.
 *
 * foods.allergens is also not the only signal: contains_dairy and
 * contains_egg are populated on rows whose allergens array is empty (masala
 * dosa, ven pongal), so a normalised dairy or egg allergy is satisfied by
 * either.
 */

const SYNONYMS: Record<string, string> = {
  milk: 'dairy',
  lactose: 'dairy',
  paneer: 'dairy',
  cheese: 'dairy',
  curd: 'dairy',
  dahi: 'dairy',
  yogurt: 'dairy',
  yoghurt: 'dairy',
  ghee: 'dairy',
  butter: 'dairy',
  wheat: 'gluten',
  atta: 'gluten',
  maida: 'gluten',
  eggs: 'egg',
  peanut: 'peanuts',
  groundnut: 'peanuts',
  groundnuts: 'peanuts',
  soya: 'soy',
  almond: 'nuts',
  almonds: 'nuts',
  cashew: 'nuts',
  cashews: 'nuts',
  walnut: 'nuts',
  walnuts: 'nuts',
  nut: 'nuts',
  'tree nuts': 'nuts',
};

/** The foods.allergens tag a free-text term stands for, or the trimmed,
 *  lowercased term itself when it is not a known synonym. */
export function canonicalAllergen(term: string): string {
  const t = term.trim().toLowerCase();
  return SYNONYMS[t] ?? t;
}

export interface AllergenFacts {
  allergens: string[];
  containsDairy: boolean;
  containsEgg: boolean;
}

/**
 * The canonical allergen tag this food shares with one of the user's
 * declared allergies, or null when there is no match.
 */
export function matchesAllergy(userAllergy: string, food: AllergenFacts): string | null {
  const mine = canonicalAllergen(userAllergy);
  if (!mine) return null;

  if (food.allergens.some((a) => canonicalAllergen(a) === mine)) return mine;
  if (mine === 'dairy' && food.containsDairy) return 'dairy';
  if (mine === 'egg' && food.containsEgg) return 'egg';
  return null;
}

/** The first of the user's allergies this food matches, or null. */
export function firstAllergyMatch(userAllergies: string[], food: AllergenFacts): string | null {
  for (const mine of userAllergies) {
    const hit = matchesAllergy(mine, food);
    if (hit) return hit;
  }
  return null;
}
