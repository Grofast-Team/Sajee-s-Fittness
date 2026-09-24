import type { CoachAnswer } from './types';

/**
 * Render a CoachAnswer as plain facts for the model's framing call - the
 * only description of "what happened" it is given for turn 2. The model
 * frames this in one sentence; it must not restate a number differently
 * than it appears here (COACH_SYSTEM enforces that rule at the prompt
 * level - this function is what makes the rule checkable at all).
 */
export function describeCoachAnswer(answer: CoachAnswer): string {
  switch (answer.kind) {
    case 'single_food':
      return (
        `${answer.name}, ${answer.grams} g: ${answer.kcal} kcal, ${answer.proteinG} g protein. ` +
        (answer.fitsRemaining
          ? 'This fits inside what is left today.'
          : 'This goes over what is left today - that is fine, just say so plainly.')
      );

    case 'allergy_conflict':
      return (
        `${answer.food} contains ${answer.allergen}, which is on this user's allergy list. ` +
        'Do not recommend it - say so, and suggest they ask for a substitute instead.'
      );

    case 'diet_conflict':
      return (
        `${answer.food} does not fit this user's ${answer.diet} diet. ` +
        'Do not recommend it - say so, and suggest they ask for a version that fits their diet instead.'
      );

    case 'food_options':
      return (
        answer.options
          .map(
            (o) =>
              `${o.name} (${o.matchedOn === 'cheapest' ? 'cheapest' : 'best protein fit'}), ${o.grams} g: ` +
              `${o.kcal} kcal, ${o.proteinG} g protein` +
              (o.costRupees != null ? `, about ₹${o.costRupees}` : ''),
          )
          .join(' ') + ` ${answer.note}`
      );

    case 'substitution':
      return (
        `Swap ${answer.original} for ${answer.substitute} at a ratio of ${answer.ratio}:1.` +
        (answer.note ? ` ${answer.note}` : '')
      );

    case 'workout':
      return `${answer.name}: ${answer.minutes} minutes, focused on ${answer.focus}.`;

    case 'recovery':
      return (
        `${answer.headline} Steps: ${answer.steps.join(' ')}` + (answer.ask ? ` ${answer.ask}` : '')
      );

    case 'unavailable':
      return answer.reason;
  }
}
