/**
 * Matching what someone typed as an allergy against a food's allergen tags.
 *
 * Onboarding collects allergies as free text ("peanuts, shellfish…"), while
 * public.foods.allergens uses a small fixed vocabulary (dairy, egg, gluten,
 * peanuts, nuts, soy, fish). An exact string comparison would tell someone
 * who wrote "milk" that a dairy dish is fine - the most dangerous wrong
 * answer the coach could give - so each tag carries the everyday words that
 * mean it. Where a word is ambiguous ("nut"), it matches every tag it could
 * mean: a false warning costs a substitution, a missed one costs far more.
 */
const TAG_WORDS: Record<string, string[]> = {
  dairy: [
    'dairy', 'milk', 'lactose', 'curd', 'paneer', 'cheese', 'ghee', 'butter',
    'yogurt', 'yoghurt', 'cream', 'casein', 'whey',
  ],
  egg: ['egg', 'eggs'],
  gluten: ['gluten', 'wheat', 'atta', 'maida', 'coeliac', 'celiac', 'barley', 'rye'],
  peanuts: ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'nut', 'nuts'],
  nuts: [
    'nut', 'nuts', 'tree nut', 'tree nuts', 'almond', 'almonds', 'cashew', 'cashews',
    'walnut', 'walnuts', 'pistachio', 'pistachios',
  ],
  soy: ['soy', 'soya', 'soybean', 'soybeans'],
  fish: ['fish', 'seafood'],
  shellfish: ['shellfish', 'seafood', 'prawn', 'prawns', 'shrimp', 'crab', 'lobster'],
  sesame: ['sesame', 'til'],
};

function normalise(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ');
}

function singular(word: string): string {
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

function matches(tag: string, typed: string): boolean {
  if (typed === tag || singular(typed) === singular(tag)) return true;
  return (TAG_WORDS[tag] ?? []).includes(typed);
}

/** The first of the food's tags that something the user listed means, or null. */
export function findAllergenConflict(foodAllergens: string[], userAllergies: string[]): string | null {
  const typed = userAllergies.map(normalise).filter((w) => w.length > 0);
  for (const raw of foodAllergens) {
    const tag = normalise(raw);
    if (typed.some((t) => matches(tag, t))) return tag;
  }
  return null;
}
