import { describe, expect, it } from 'vitest';
import { swapIngredient, type SwapIngredientInput } from '@/lib/coach/swap-ingredient';

describe('swapIngredient', () => {
  it('answers honestly when there is no substitute on file', () => {
    const input: SwapIngredientInput = { originalName: 'rare cheese', candidates: [] };
    const answer = swapIngredient(input);
    expect(answer.kind).toBe('unavailable');
    if (answer.kind === 'unavailable') expect(answer.reason).toContain('rare cheese');
  });

  it('returns the only candidate when there is just one', () => {
    const answer = swapIngredient({
      originalName: 'egg',
      candidates: [{ substituteName: 'soya chunks', ratio: 0.5, reason: 'vegetarian', note: null }],
    });
    expect(answer.kind).toBe('substitution');
    if (answer.kind === 'substitution') {
      expect(answer.original).toBe('egg');
      expect(answer.substitute).toBe('soya chunks');
      expect(answer.ratio).toBe(0.5);
    }
  });

  it("prefers an 'unavailable' reason over a mere preference, matching what the chip actually asks", () => {
    const answer = swapIngredient({
      originalName: 'chicken breast',
      candidates: [
        { substituteName: 'tea with milk and sugar', ratio: 1, reason: 'preference', note: null },
        { substituteName: 'egg whites', ratio: 1.6, reason: 'unavailable', note: 'Three eggs for 100 g chicken.' },
      ],
    });
    expect(answer.kind).toBe('substitution');
    if (answer.kind === 'substitution') expect(answer.substitute).toBe('egg whites');
  });
});
