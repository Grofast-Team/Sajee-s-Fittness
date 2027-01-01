import { describe, expect, it } from 'vitest';
import { dueUnticked, previousDay, progress, streak, tickedOn, type ChecklistItem } from '@/lib/engines/checklist';

const item = (id: string, remindAt: string | null = null, createdOn = '2026-12-01'): ChecklistItem => ({
  id, label: id, remindAt, createdOn,
});

describe('checklist engine', () => {
  it('counts today\'s progress', () => {
    const items = [item('a'), item('b'), item('c')];
    const ticks = [{ itemId: 'a', day: '2027-01-01' }, { itemId: 'b', day: '2026-12-31' }];
    expect(progress(items, tickedOn(ticks, '2027-01-01'))).toEqual({ done: 1, total: 3 });
  });

  it('reminds only for items past their time and still unticked, earliest first', () => {
    const items = [item('read', '21:30'), item('gym', '06:00'), item('water', '14:00'), item('none')];
    const due = dueUnticked(items, new Set(['water']), '15:00');
    expect(due.map((i) => i.id)).toEqual(['gym']);
    expect(dueUnticked(items, new Set(), '21:30').map((i) => i.id)).toEqual(['gym', 'water', 'read']);
  });

  it('steps back a day across month and year ends', () => {
    expect(previousDay('2027-01-01')).toBe('2026-12-31');
    expect(previousDay('2024-03-01')).toBe('2024-02-29');
  });

  it('counts a streak to yesterday when today is not done yet', () => {
    const items = [item('a'), item('b')];
    const ticks = ['2026-12-30', '2026-12-31'].flatMap((day) => [
      { itemId: 'a', day }, { itemId: 'b', day },
    ]);
    ticks.push({ itemId: 'a', day: '2027-01-01' });
    expect(streak(items, ticks, '2027-01-01')).toBe(2);
    ticks.push({ itemId: 'b', day: '2027-01-01' });
    expect(streak(items, ticks, '2027-01-01')).toBe(3);
  });

  it('does not hold a new item against days before it existed', () => {
    const items = [item('a', null, '2026-12-01'), item('new', null, '2027-01-01')];
    const ticks = [{ itemId: 'a', day: '2026-12-31' }];
    expect(streak(items, ticks, '2027-01-01')).toBe(1);
  });

  it('is zero with no items or a missed yesterday', () => {
    expect(streak([], [], '2027-01-01')).toBe(0);
    expect(streak([item('a')], [{ itemId: 'a', day: '2026-12-30' }], '2027-01-01')).toBe(0);
  });
});
