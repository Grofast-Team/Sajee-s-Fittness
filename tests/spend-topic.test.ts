import { describe, expect, it } from 'vitest';
import { monthWindow, spendGroupKey, spendLabel, summariseMonth, uniqueTopics } from '@/lib/engines/money';

const window = monthWindow(new Date('2027-01-15T12:00:00'), 1);

describe('spend topics', () => {
  it('labels a spend by its own topic, else its category', () => {
    expect(spendLabel({ category: 'other', topic: ' Petrol ' })).toBe('Petrol');
    expect(spendLabel({ category: 'groceries', topic: null })).toBe('Groceries');
  });

  it('groups topics ignoring case and spacing', () => {
    expect(spendGroupKey({ category: 'other', topic: 'petrol' })).toBe(spendGroupKey({ category: 'other', topic: ' Petrol ' }));
    expect(spendGroupKey({ category: 'other', topic: '' })).toBe('other');
  });

  it('gives a topic its own line in the month breakdown, total unchanged', () => {
    const s = summariseMonth(
      [
        { amountPaise: 30000, category: 'other', spentOn: '2027-01-02', topic: 'Petrol' },
        { amountPaise: 20000, category: 'other', spentOn: '2027-01-03', topic: 'petrol' },
        { amountPaise: 5000, category: 'other', spentOn: '2027-01-03' },
        { amountPaise: 10000, category: 'groceries', spentOn: '2027-01-04' },
      ],
      window,
      null,
    );
    expect(s.totalPaise).toBe(65000);
    expect(s.byCategory.map((c) => [c.label, c.paise])).toEqual([
      ['Petrol', 50000],
      ['Groceries', 10000],
      ['Other', 5000],
    ]);
  });

  it('keeps recent topics unique, newest first, capped', () => {
    expect(uniqueTopics(['Petrol', 'gym', 'petrol', null, '  ', 'Gym ', 'Amma'], 2)).toEqual(['Petrol', 'gym']);
  });
});
