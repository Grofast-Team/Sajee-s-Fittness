import type { CoachAnswer } from './types';

export interface SubstituteCandidate {
  substituteName: string;
  ratio: number;
  reason:
    | 'unavailable'
    | 'cheaper'
    | 'vegetarian'
    | 'vegan'
    | 'allergy'
    | 'no_cook'
    | 'no_fridge'
    | 'preference'
    | 'higher_protein';
  note: string | null;
}

export interface SwapIngredientInput {
  originalName: string;
  candidates: SubstituteCandidate[];
}

/**
 * "I have no eggs" is the chip's own wording, so an 'unavailable' reason row
 * is the most relevant match when one exists; the rest of the order is a
 * reasonable next-best guess, not load-bearing since public.ingredient_substitutions
 * has at most a handful of rows per food today.
 */
const PREFERRED_REASON_ORDER: SubstituteCandidate['reason'][] = [
  'unavailable',
  'allergy',
  'vegetarian',
  'vegan',
  'no_cook',
  'no_fridge',
  'higher_protein',
  'cheaper',
  'preference',
];

export function swapIngredient(input: SwapIngredientInput): CoachAnswer {
  if (input.candidates.length === 0) {
    return {
      kind: 'unavailable',
      reason: `We don't have a substitute on file for ${input.originalName} yet.`,
    };
  }

  const best = input.candidates
    .slice()
    .sort((a, b) => PREFERRED_REASON_ORDER.indexOf(a.reason) - PREFERRED_REASON_ORDER.indexOf(b.reason))[0];

  return {
    kind: 'substitution',
    original: input.originalName,
    substitute: best.substituteName,
    ratio: best.ratio,
    note: best.note,
  };
}
