import type { CoachReply } from '@/lib/ai/schemas';
import { safetyReply } from './safety-responses';
import type { CoachAnswer } from './types';

export interface CoachResponseBody {
  reply: string;
  answer: CoachAnswer | null;
  safetyConcern: CoachReply['safetyConcern'];
  suggestedActions: CoachReply['suggestedActions'];
  rememberedFacts: CoachReply['rememberedFacts'];
}

/**
 * The JSON body /api/coach returns, given the model's framing reply and the
 * handler's answer.
 *
 * When the model flags a safety concern, everything it produced is
 * **replaced**, not appended to: its reply becomes the canned text for that
 * concern, and the answer card, suggested actions and remembered facts are
 * all dropped, so nothing from a turn like "I have been purging" can leak
 * through as a plan, a deep link or a stored "preference" (design spec,
 * "Safety interception"). Kept pure and separate from the route so this -
 * the highest-stakes branch in the feature - can be tested directly.
 */
export function finalizeCoachResponse(reply: CoachReply, answer: CoachAnswer | null): CoachResponseBody {
  if (reply.safetyConcern !== 'none') {
    return {
      reply: safetyReply(reply.safetyConcern),
      answer: null,
      safetyConcern: reply.safetyConcern,
      suggestedActions: [],
      rememberedFacts: [],
    };
  }

  return {
    reply: reply.reply,
    answer,
    safetyConcern: 'none',
    suggestedActions: reply.suggestedActions,
    rememberedFacts: reply.rememberedFacts,
  };
}
