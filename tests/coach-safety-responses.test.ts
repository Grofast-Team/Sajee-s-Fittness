import { describe, expect, it } from 'vitest';
import { safetyReply } from '@/lib/coach/safety-responses';

describe('safetyReply', () => {
  const concerns = ['disordered_eating', 'extreme_restriction', 'medical', 'self_harm'] as const;

  it('has a non-empty, distinct message for every concern the schema can produce', () => {
    const messages = concerns.map((c) => safetyReply(c));
    for (const message of messages) {
      expect(message.length).toBeGreaterThan(20);
    }
    expect(new Set(messages).size).toBe(concerns.length);
  });

  it('points toward a professional rather than continuing to coach', () => {
    expect(safetyReply('disordered_eating')).toMatch(/doctor|therapist/i);
    expect(safetyReply('medical')).toMatch(/doctor|pharmacist/i);
    expect(safetyReply('self_harm')).toMatch(/crisis|someone you trust|doctor/i);
  });

  it('never states a number', () => {
    for (const c of concerns) {
      expect(safetyReply(c)).not.toMatch(/\d/);
    }
  });
});
