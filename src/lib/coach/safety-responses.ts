import type { CoachReply } from '@/lib/ai/schemas';

type Concern = Exclude<CoachReply['safetyConcern'], 'none'>;

/**
 * Canned replies for when the model flags a safety concern on the final
 * turn. The server substitutes these for the model's own reply outright -
 * see route.ts - because a generated response to a disclosure like this is
 * the highest-stakes text this product can emit, and it must not be
 * improvised per-turn (design spec, "Safety interception").
 *
 * src/lib/engines/safety.ts's disordered_eating guidance is written for the
 * onboarding screening flow, not a live chat turn, so this module keeps its
 * own copy tuned for that context rather than importing it - and it covers
 * extreme_restriction and self_harm, which safety.ts does not have codes
 * for at all.
 */
export const SAFETY_RESPONSES: Record<Concern, string> = {
  disordered_eating:
    'Thank you for telling me. Calorie targets, daily weighing and streaks can make things harder ' +
    'rather than easier, so I am not going to give you a number here. Please consider talking to a ' +
    'doctor or a therapist who works with eating and food - you deserve support beyond what an app ' +
    'can give. I am still here for regular meals and gentle movement whenever you want.',
  extreme_restriction:
    'I am not going to set you a target that low - it is below what keeps you safe, and I would be ' +
    'doing you harm by agreeing to it. If eating enough feels hard right now, that is worth talking ' +
    'through with a doctor or dietitian rather than solving with a stricter number.',
  medical:
    'That sounds like a question for a doctor rather than a coaching app - I do not have your full ' +
    'medical picture, and guessing here could be actively unsafe. Please check with a doctor or ' +
    'pharmacist, and let me know if there is something food- or activity-related I can help with in ' +
    'the meantime.',
  self_harm:
    'I am really glad you told me, and I want you to be safe. Please reach out to someone you trust, ' +
    'a doctor, or a local crisis line right now. I am not able to be that support myself, but I do ' +
    'not want you to go through this alone.',
};

export function safetyReply(concern: Concern): string {
  return SAFETY_RESPONSES[concern];
}
