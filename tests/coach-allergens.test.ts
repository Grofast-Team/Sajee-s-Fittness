import { describe, expect, it } from 'vitest';
import { findAllergenConflict } from '@/lib/coach/allergens';

describe('findAllergenConflict', () => {
  it('matches an exact tag regardless of case or spacing', () => {
    expect(findAllergenConflict(['dairy'], ['  Dairy '])).toBe('dairy');
  });

  it('matches the everyday words people type at onboarding to the food tags', () => {
    expect(findAllergenConflict(['dairy'], ['milk'])).toBe('dairy');
    expect(findAllergenConflict(['dairy'], ['paneer'])).toBe('dairy');
    expect(findAllergenConflict(['egg'], ['eggs'])).toBe('egg');
    expect(findAllergenConflict(['gluten'], ['wheat'])).toBe('gluten');
    expect(findAllergenConflict(['peanuts'], ['peanut'])).toBe('peanuts');
    expect(findAllergenConflict(['peanuts'], ['groundnuts'])).toBe('peanuts');
    expect(findAllergenConflict(['soy'], ['soya'])).toBe('soy');
  });

  it('errs on the side of caution for a plain "nut" allergy, covering peanuts too', () => {
    expect(findAllergenConflict(['nuts'], ['nut'])).toBe('nuts');
    expect(findAllergenConflict(['peanuts'], ['nuts'])).toBe('peanuts');
  });

  it('handles a simple plural for a tag it has no synonyms for', () => {
    expect(findAllergenConflict(['mustard'], ['mustards'])).toBe('mustard');
  });

  it('returns null when nothing the user listed is in the food', () => {
    expect(findAllergenConflict(['dairy', 'gluten'], ['shellfish', 'peanuts'])).toBeNull();
    expect(findAllergenConflict([], ['milk'])).toBeNull();
    expect(findAllergenConflict(['dairy'], [])).toBeNull();
  });

  it('ignores empty entries rather than matching everything', () => {
    expect(findAllergenConflict(['dairy'], ['', '   '])).toBeNull();
  });
});
