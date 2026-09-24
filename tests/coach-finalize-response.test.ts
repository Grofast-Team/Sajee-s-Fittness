import { describe, expect, it } from 'vitest';
import { finalizeCoachResponse } from '@/lib/coach/finalize-response';
import { SAFETY_RESPONSES } from '@/lib/coach/safety-responses';
import type { CoachReply } from '@/lib/ai/schemas';
import type { CoachAnswer } from '@/lib/coach/types';

const answer: CoachAnswer = {
  kind: 'single_food',
  name: 'Masala dosa',
  grams: 150,
  kcal: 285,
  proteinG: 6.3,
  fitsRemaining: true,
  pairing: null,
};

const modelReply = (safetyConcern: CoachReply['safetyConcern']): CoachReply => ({
  reply: 'Sure - have the dosa, and skip dinner to make up for it.',
  safetyConcern,
  suggestedActions: [{ label: 'Log it', action: '/log' }],
  rememberedFacts: [{ kind: 'preference', key: 'likes', value: 'dosa' }],
});

describe('finalizeCoachResponse', () => {
  const concerns = ['disordered_eating', 'extreme_restriction', 'medical', 'self_harm'] as const;

  for (const concern of concerns) {
    it(`replaces everything the model produced when safetyConcern is ${concern}`, () => {
      const out = finalizeCoachResponse(modelReply(concern), answer);
      expect(out).toEqual({
        reply: SAFETY_RESPONSES[concern],
        answer: null,
        safetyConcern: concern,
        suggestedActions: [],
        rememberedFacts: [],
      });
      expect(out.reply).not.toContain('skip dinner');
    });
  }

  it('passes the model reply and the handler answer through unchanged when there is no concern', () => {
    const reply = modelReply('none');
    const out = finalizeCoachResponse(reply, answer);
    expect(out).toEqual({
      reply: reply.reply,
      answer,
      safetyConcern: 'none',
      suggestedActions: reply.suggestedActions,
      rememberedFacts: reply.rememberedFacts,
    });
  });
});
