import { describe, expect, it } from 'vitest';
import { STEPS, allowsOwnWords } from '@/lib/onboarding-steps';
import { answersSchema } from '@/lib/onboarding-schema';

const field = (id: string) => STEPS.flatMap((s) => s.fields).find((f) => f.id === id)!;

describe('"Something else" on setup questions', () => {
  it('is offered on optional option questions', () => {
    expect(allowsOwnWords(field('goal'))).toBe(true);
    expect(allowsOwnWords(field('diet'))).toBe(true);
    expect(allowsOwnWords(field('cuisines'))).toBe(true);
    expect(allowsOwnWords(field('activities'))).toBe(true);
  });

  it('is not offered on required, yes/no or typed questions', () => {
    expect(allowsOwnWords(field('sex'))).toBe(false);
    expect(allowsOwnWords(field('cooksOwnFood'))).toBe(false);
    expect(allowsOwnWords(field('allergies'))).toBe(false);
    expect(allowsOwnWords(field('age'))).toBe(false);
  });

  it('is offered somewhere on most steps', () => {
    const steps = STEPS.filter((s) => s.fields.some(allowsOwnWords));
    expect(steps.length).toBeGreaterThanOrEqual(5);
  });

  it('accepts own-words answers and defaults to none', () => {
    const base = { name: 'S', age: 30, sex: 'male', heightCm: 170, weightKg: 80 };
    expect(answersSchema.parse(base).ownWords).toEqual({});
    const parsed = answersSchema.parse({ ...base, ownWords: { diet: 'Veg on Tuesdays, non-veg other days' } });
    expect(parsed.ownWords.diet).toContain('Tuesdays');
  });

  it('rejects an over-long answer', () => {
    const base = { name: 'S', age: 30, sex: 'male', heightCm: 170, weightKg: 80 };
    expect(answersSchema.safeParse({ ...base, ownWords: { diet: 'x'.repeat(301) } }).success).toBe(false);
  });
});
