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
  cream: 'dairy',
  whey: 'dairy',
  casein: 'dairy',
  wheat: 'gluten',
  atta: 'gluten',
  maida: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  coeliac: 'gluten',
  celiac: 'gluten',
  eggs: 'egg',
  peanut: 'peanuts',
  groundnut: 'peanuts',
  groundnuts: 'peanuts',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  til: 'sesame',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  almond: 'nuts',
  almonds: 'nuts',
  cashew: 'nuts',
  cashews: 'nuts',
  walnut: 'nuts',
  walnuts: 'nuts',
  nut: 'nuts',
  'tree nuts': 'nuts',
};

/**
 * Allergies that, declared on their own, are read as covering more than one
 * tag. Someone who types only "nuts" may well mean peanuts too, and guessing
 * wrong in that direction is the one that hurts, so the check errs wide.
 */
const ALSO_COVERS: Record<string, string[]> = {
  nuts: ['peanuts'],
  seafood: ['fish', 'shellfish'],
};

function singular(word: string): string {
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

/** The foods.allergens tag a free-text term stands for, or the trimmed,
 *  lowercased term itself when it is not a known synonym. */
export function canonicalAllergen(term: string): string {
  const t = term.trim().toLowerCase().replace(/\s+/g, ' ');
  return SYNONYMS[t] ?? t;
}

/** Equal as tags, allowing a simple plural on either side ("mustards"). */
function sameTag(a: string, b: string): boolean {
  return a === b || singular(a) === singular(b);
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

  const covered = [mine, ...(ALSO_COVERS[mine] ?? [])];
  for (const raw of food.allergens) {
    const tag = canonicalAllergen(raw);
    if (covered.some((c) => sameTag(c, tag))) return tag;
  }
  if (covered.includes('dairy') && food.containsDairy) return 'dairy';
  if (covered.some((c) => sameTag(c, 'egg')) && food.containsEgg) return 'egg';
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
