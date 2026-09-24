import type { CoachAnswer } from './types';

export interface FoodCandidate {
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
  defaultServingG: number | null;
  typicalCostPer100g: number | null;
}

/**
 * "What should I eat now?" per COACH_SYSTEM asks for cheapest, quickest, and
 * best-fit, all within budget. This handler delivers two of those three:
 * cheapest and best protein fit, both computed from real public.foods
 * columns. "Quickest" has no backing data (no prep-time column on foods,
 * and public.recipes - which does have one - has zero seeded rows), and
 * "within budget" has no numeric per-day figure available to filter on.
 * The note says so rather than silently pretending to filter on either -
 * see this plan's Global Constraints for the full reasoning.
 */
export interface WhatToEatNowInput {
  candidates: FoodCandidate[];
  remainingKcal: number;
  remainingProteinG: number;
}

function servingFacts(food: FoodCandidate) {
  const grams = food.defaultServingG ?? 100;
  return {
    grams,
    kcal: Math.round((food.kcalPer100g * grams) / 100),
    proteinG: Math.round(((food.proteinPer100g * grams) / 100) * 10) / 10,
    costRupees:
      food.typicalCostPer100g == null
        ? null
        : Math.round(((food.typicalCostPer100g * grams) / 100) * 100) / 100,
  };
}

export function whatToEatNow(input: WhatToEatNowInput): CoachAnswer {
  const withinRemaining = input.candidates.filter((f) => servingFacts(f).kcal <= input.remainingKcal);
  const pool = withinRemaining.length > 0 ? withinRemaining : input.candidates;

  if (pool.length === 0) {
    return { kind: 'unavailable', reason: 'There is nothing in the food database to suggest right now.' };
  }

  const priced = pool.filter((f) => f.typicalCostPer100g != null);
  const cheapest =
    priced.length > 0
      ? priced.slice().sort((a, b) => servingFacts(a).costRupees! - servingFacts(b).costRupees!)[0]
      : null;

  const bestFit = pool
    .slice()
    .sort(
      (a, b) =>
        Math.abs(servingFacts(a).proteinG - input.remainingProteinG) -
        Math.abs(servingFacts(b).proteinG - input.remainingProteinG),
    )[0];

  const picks: [FoodCandidate, 'best_fit' | 'cheapest'][] = [[bestFit, 'best_fit']];
  if (cheapest) picks.push([cheapest, 'cheapest']);

  const seen = new Set<string>();
  const options: Extract<CoachAnswer, { kind: 'food_options' }>['options'] = [];
  for (const [food, matchedOn] of picks) {
    if (seen.has(food.name)) continue;
    seen.add(food.name);
    const facts = servingFacts(food);
    options.push({
      name: food.name,
      grams: facts.grams,
      kcal: facts.kcal,
      proteinG: facts.proteinG,
      costRupees: facts.costRupees,
      matchedOn,
    });
  }

  return {
    kind: 'food_options',
    options,
    note:
      'Ranked on protein fit and cost from what is in the food database - cooking time and your ' +
      'daily budget are not tracked yet.',
  };
}
