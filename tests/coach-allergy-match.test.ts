import { describe, expect, it } from 'vitest';
import { canonicalAllergen, matchesAllergy } from '@/lib/coach/allergy-match';

const food = (over: Partial<{ allergens: string[]; containsDairy: boolean; containsEgg: boolean }> = {}) => ({
  allergens: [] as string[],
  containsDairy: false,
  containsEgg: false,
  ...over,
});

describe('canonicalAllergen', () => {
  it('maps free-text synonyms onto the foods.allergens vocabulary', () => {
    expect(canonicalAllergen('Milk')).toBe('dairy');
    expect(canonicalAllergen(' lactose ')).toBe('dairy');
    expect(canonicalAllergen('paneer')).toBe('dairy');
    expect(canonicalAllergen('wheat')).toBe('gluten');
    expect(canonicalAllergen('maida')).toBe('gluten');
    expect(canonicalAllergen('eggs')).toBe('egg');
    expect(canonicalAllergen('peanut')).toBe('peanuts');
    expect(canonicalAllergen('groundnut')).toBe('peanuts');
    expect(canonicalAllergen('soya')).toBe('soy');
    expect(canonicalAllergen('cashew')).toBe('nuts');
    expect(canonicalAllergen('almonds')).toBe('nuts');
  });

  it('leaves a term already in the vocabulary unchanged', () => {
    expect(canonicalAllergen('Fish')).toBe('fish');
    expect(canonicalAllergen('gluten')).toBe('gluten');
  });
});

describe('matchesAllergy', () => {
  it('matches an exact tag, case-insensitively', () => {
    expect(matchesAllergy('Dairy', food({ allergens: ['dairy'] }))).toBe('dairy');
  });

  it('matches a plural the user typed against the singular tag', () => {
    expect(matchesAllergy('eggs', food({ allergens: ['egg'] }))).toBe('egg');
  });

  it('matches a synonym the user typed against the canonical tag', () => {
    expect(matchesAllergy('milk', food({ allergens: ['dairy'] }))).toBe('dairy');
    expect(matchesAllergy('peanut', food({ allergens: ['peanuts'] }))).toBe('peanuts');
    expect(matchesAllergy('wheat', food({ allergens: ['gluten', 'dairy'] }))).toBe('gluten');
  });

  it('falls back to contains_dairy when the allergens array is empty', () => {
    expect(matchesAllergy('lactose', food({ containsDairy: true }))).toBe('dairy');
  });

  it('falls back to contains_egg when the allergens array is empty', () => {
    expect(matchesAllergy('eggs', food({ containsEgg: true }))).toBe('egg');
  });

  it('returns null when the food does not contain the allergen', () => {
    expect(matchesAllergy('peanut', food({ allergens: ['dairy'], containsDairy: true }))).toBeNull();
    expect(matchesAllergy('fish', food())).toBeNull();
  });

  it('does not let the dairy fallback answer for an unrelated allergy', () => {
    expect(matchesAllergy('eggs', food({ containsDairy: true }))).toBeNull();
  });

  it('knows the everyday words for every tag, not only the common ones', () => {
    expect(matchesAllergy('whey', food({ allergens: ['dairy'] }))).toBe('dairy');
    expect(matchesAllergy('cream', food({ allergens: ['dairy'] }))).toBe('dairy');
    expect(matchesAllergy('coeliac', food({ allergens: ['gluten'] }))).toBe('gluten');
    expect(matchesAllergy('barley', food({ allergens: ['gluten'] }))).toBe('gluten');
    expect(matchesAllergy('soybeans', food({ allergens: ['soy'] }))).toBe('soy');
    expect(matchesAllergy('til', food({ allergens: ['sesame'] }))).toBe('sesame');
    expect(matchesAllergy('prawns', food({ allergens: ['shellfish'] }))).toBe('shellfish');
  });

  it('errs on the side of caution for a plain "nut" allergy, covering peanuts too', () => {
    expect(matchesAllergy('nut', food({ allergens: ['peanuts'] }))).toBe('peanuts');
    expect(matchesAllergy('nuts', food({ allergens: ['peanuts'] }))).toBe('peanuts');
    expect(matchesAllergy('nuts', food({ allergens: ['nuts'] }))).toBe('nuts');
  });

  it('treats a seafood allergy as covering both fish and shellfish', () => {
    expect(matchesAllergy('seafood', food({ allergens: ['fish'] }))).toBe('fish');
    expect(matchesAllergy('seafood', food({ allergens: ['shellfish'] }))).toBe('shellfish');
  });

  it('handles a simple plural for a tag it has no synonyms for', () => {
    expect(matchesAllergy('mustards', food({ allergens: ['mustard'] }))).toBe('mustard');
  });

  it('ignores a blank allergy entry', () => {
    expect(matchesAllergy('  ', food({ allergens: ['dairy'], containsDairy: true }))).toBeNull();
  });
});
