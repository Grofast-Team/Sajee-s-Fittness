import { describe, expect, it, vi } from 'vitest';
import { buddyTools, type BuddyStore } from '@/lib/buddy/tools';

vi.mock('server-only', () => ({}));

/** A store that records what the tools asked it to do. */
function fakeStore(over: Partial<BuddyStore> = {}) {
  const calls = {
    spends: [] as unknown[],
    meals: [] as unknown[],
    memories: [] as { fact: string; source: string }[],
    interview: [] as unknown[],
  };
  const store: BuddyStore = {
    insertSpend: async (s) => {
      calls.spends.push(s);
      return { ok: true, id: 'spend-1' };
    },
    findFood: async (q) =>
      q === 'dosa' ? { id: 'food-dosa', name: 'Plain dosa' } : q === 'rice' ? { id: 'food-rice', name: 'Rice' } : null,
    servings: async (id) =>
      id === 'food-rice'
        ? [
            { unitLabel: 'cup', isDefault: false },
            { unitLabel: 'katori', isDefault: true },
            { unitLabel: 'plate', isDefault: false },
          ]
        : [
            { unitLabel: 'large', isDefault: false },
            { unitLabel: 'piece', isDefault: true },
          ],
    fitnessOn: async () => true,
    logFood: async (input) => {
      calls.meals.push(input);
      return { ok: true, logId: 'log-1', kcal: 260, proteinG: 6 };
    },
    memories: async () => ['Salary comes on the 5th'],
    addMemory: async (fact, source) => {
      calls.memories.push({ fact, source });
    },
    interviewState: async () => ({ status: 'in_progress', done: [] }),
    saveInterviewState: async (s) => {
      calls.interview.push(s);
    },
    ...over,
  };
  return { store, calls };
}

const opts = { toolCallId: 't1', messages: [] };
const make = (store: BuddyStore, memorySource: 'chat' | 'interview' = 'chat') =>
  buddyTools({ store, todayIso: '2027-01-02', memorySource });

describe('save_spend', () => {
  it('saves ₹300 as Petrol under Other, in paise', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_spend.execute!({ amountRupees: 300, topic: 'Petrol' }, opts);
    expect(calls.spends).toEqual([
      { amountPaise: 30000, category: 'other', topic: 'Petrol', note: undefined, spentOn: '2027-01-02' },
    ]);
    expect(out).toEqual({ kind: 'spend', ok: true, spendId: 'spend-1', label: 'Petrol', amountPaise: 30000 });
  });

  it('files "nethu" under yesterday', async () => {
    const { store, calls } = fakeStore();
    await make(store).save_spend.execute!({ amountRupees: 80, category: 'eating_out', day: 'yesterday' }, opts);
    expect(calls.spends).toMatchObject([{ category: 'eating_out', spentOn: '2027-01-01' }]);
  });

  it('keeps a category that fits, with their words as the note', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_spend.execute!({ amountRupees: 80, category: 'eating_out', topic: 'Lunch' }, opts);
    expect(calls.spends).toMatchObject([{ category: 'eating_out', topic: undefined, note: 'Lunch' }]);
    expect(out).toMatchObject({ ok: true, label: expect.stringContaining('Lunch') });
  });

  it('saves nothing for a zero amount', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_spend.execute!({ amountRupees: 0, topic: 'Petrol' }, opts);
    expect(calls.spends).toEqual([]);
    expect(out).toMatchObject({ kind: 'spend', ok: false });
  });
});

describe('save_meal', () => {
  it('logs 2 dosa using the default serving', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_meal.execute!({ food: 'dosa', count: 2, meal: 'lunch' }, opts);
    expect(calls.meals).toEqual([
      { foodId: 'food-dosa', meal: 'lunch', logDate: '2027-01-02', serving: { unitLabel: 'piece', count: 2 } },
    ]);
    expect(out).toEqual({ kind: 'meal', ok: true, logId: 'log-1', description: '2 piece Plain dosa', kcal: 260 });
  });

  it('uses the measure they said, e.g. 1 plate rice', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_meal.execute!({ food: 'rice', count: 1, unit: 'plates' }, opts);
    expect(calls.meals).toMatchObject([{ serving: { unitLabel: 'plate', count: 1 } }]);
    expect(out).toMatchObject({ description: '1 plate Rice' });
  });

  it('asks instead of guessing when the measure they said is not one the food has', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_meal.execute!({ food: 'rice', count: 1, unit: 'ladle' }, opts);
    expect(calls.meals).toEqual([]);
    expect((out as { needsClarification: string }).needsClarification).toMatch(/katori/);
  });

  it('logs by weight when grams are given', async () => {
    const { store, calls } = fakeStore();
    await make(store).save_meal.execute!({ food: 'dosa', grams: 150 }, opts);
    expect(calls.meals).toMatchObject([{ foodId: 'food-dosa', grams: 150, meal: 'other' }]);
  });

  it('asks how much instead of guessing', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_meal.execute!({ food: 'dosa' }, opts);
    expect(calls.meals).toEqual([]);
    expect(out).toMatchObject({ kind: 'meal', ok: false });
    expect((out as { needsClarification: string }).needsClarification).toMatch(/piece/);
  });

  it('asks about a food it cannot find', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).save_meal.execute!({ food: 'konjam sadham', count: 1 }, opts);
    expect(calls.meals).toEqual([]);
    expect((out as { needsClarification: string }).needsClarification).toMatch(/konjam sadham/);
  });

  it('does not log food when Fitness is off', async () => {
    const { store, calls } = fakeStore({ fitnessOn: async () => false });
    const out = await make(store).save_meal.execute!({ food: 'dosa', count: 2 }, opts);
    expect(calls.meals).toEqual([]);
    expect(out).toEqual({ kind: 'meal', ok: false, error: 'fitness_off' });
  });
});

describe('remember', () => {
  it('keeps a new fact, tidied, marked with where it came from', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store, 'interview').remember.execute!({ fact: '  veg on tuesdays ' }, opts);
    expect(calls.memories).toEqual([{ fact: 'Veg on tuesdays', source: 'interview' }]);
    expect(out).toEqual({ kind: 'memory', saved: true, fact: 'Veg on tuesdays' });
  });

  it('skips a fact it already knows', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).remember.execute!({ fact: 'salary comes on the 5th.' }, opts);
    expect(calls.memories).toEqual([]);
    expect(out).toMatchObject({ kind: 'memory', saved: false });
  });
});

describe('interview_progress', () => {
  it('records a finished topic', async () => {
    const { store, calls } = fakeStore();
    const out = await make(store).interview_progress.execute!({ event: 'topic_done', topic: 'food' }, opts);
    expect(calls.interview).toEqual([{ status: 'in_progress', done: ['food'] }]);
    expect(out).toEqual({ kind: 'interview', status: 'in_progress', done: ['food'] });
  });
});
