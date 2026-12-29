import type { CoachAnswer } from './types';

/**
 * "I only have ₹80 for dinner" needs reconciled food prices to answer
 * honestly. public.food_prices has zero rows (design spec's own stated
 * blocker), and while public.foods.typical_cost_per_100g does have seed
 * values, they are unverified byproducts of nutrition seeding
 * (data_confidence 'low'/'medium', never reconciled as prices) - not a
 * foundation to hand someone an actual spending decision on. Kept
 * Unavailable per the approved design spec rather than silently building
 * on that seed data.
 */
export function budgetMealAnswer(): CoachAnswer {
  return {
    kind: 'unavailable',
    reason: 'Budget-based meal suggestions need reconciled food prices, and that data is not ready yet.',
  };
}
