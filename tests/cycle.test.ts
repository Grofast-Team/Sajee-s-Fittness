import { describe, expect, it } from 'vitest';
import {
  buildCycleView,
  findPeriods,
  isLoggableDay,
  type CycleDay,
  type Flow,
  type Symptom,
} from '@/lib/engines/cycle';

const d = (day: string, flow: Flow | null, symptoms: Symptom[] = []): CycleDay => ({ day, flow, symptoms });

/** UTC date arithmetic for building fixtures. Test-only. */
function addDaysForTest(day: string, n: number): string {
  const [y, m, dd] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
}

describe('findPeriods', () => {
  it('never starts a period from spotting alone', () => {
    expect(findPeriods([d('2026-11-01', 'spotting')])).toEqual([]);
  });

  it('does not end a period on a single missing day', () => {
    expect(findPeriods([d('2026-11-01', 'medium'), d('2026-11-02', 'light'), d('2026-11-04', 'light')])).toEqual([
      { start: '2026-11-01', end: '2026-11-04' },
    ]);
  });

  it('splits a period on a two-day gap', () => {
    expect(findPeriods([d('2026-11-01', 'heavy'), d('2026-11-04', 'light')])).toEqual([
      { start: '2026-11-01', end: '2026-11-01' },
      { start: '2026-11-04', end: '2026-11-04' },
    ]);
  });

  it('treats a spotting day inside a period as a gap day', () => {
    expect(findPeriods([d('2026-11-01', 'heavy'), d('2026-11-02', 'spotting'), d('2026-11-03', 'light')])).toEqual([
      { start: '2026-11-01', end: '2026-11-03' },
    ]);
  });

  it('sorts unsorted input', () => {
    expect(findPeriods([d('2026-12-01', 'light'), d('2026-11-01', 'heavy')]).map((p) => p.start)).toEqual([
      '2026-11-01',
      '2026-12-01',
    ]);
  });

  it('ignores symptoms-only days', () => {
    expect(findPeriods([d('2026-11-01', null, ['cramps'])])).toEqual([]);
  });
});

describe('prediction tiers', () => {
  it('predicts nothing with no period logged', () => {
    expect(buildCycleView([], '2026-12-31').prediction).toBeNull();
  });

  it('uses the typical 21-35 day range after one period', () => {
    expect(buildCycleView([d('2026-12-20', 'medium')], '2026-12-31').prediction).toEqual({
      from: '2027-01-10',
      to: '2027-01-24',
      tier: 'typical',
      basedOn: 0,
    });
  });

  it('is rough, mean ± 3, after one completed cycle', () => {
    expect(buildCycleView([d('2026-11-22', 'medium'), d('2026-12-20', 'medium')], '2026-12-31').prediction).toEqual({
      from: '2027-01-14',
      to: '2027-01-20',
      tier: 'rough',
      basedOn: 1,
    });
  });

  it('is personal, mean ± max(2, sd), after three completed cycles', () => {
    const days = ['2026-09-25', '2026-10-23', '2026-11-22', '2026-12-18'].map((s) => d(s, 'medium'));
    expect(buildCycleView(days, '2026-12-31').prediction).toEqual({
      from: '2027-01-13',
      to: '2027-01-17',
      tier: 'personal',
      basedOn: 3,
    });
  });

  it('uses only the six most recent counted cycles', () => {
    const eight = Array.from({ length: 8 }, (_, i) => d(addDaysForTest('2026-05-01', i * 28), 'medium'));
    expect(buildCycleView(eight, '2026-12-31').prediction?.basedOn).toBe(6);
  });

  it('shows a 70-day gap as an uncounted cycle and leaves it out of the prediction', () => {
    const v = buildCycleView(
      [d('2026-08-01', 'medium'), d('2026-10-10', 'medium'), d('2026-11-07', 'medium')],
      '2026-11-20',
    );
    expect(v.cycles).toEqual([
      { start: '2026-08-01', days: 70, counted: false },
      { start: '2026-10-10', days: 28, counted: true },
    ]);
    expect(v.prediction?.tier).toBe('rough');
    expect(v.prediction?.basedOn).toBe(1);
  });

  it('falls back to the typical range when every cycle is uncounted', () => {
    const v = buildCycleView([d('2026-08-01', 'medium'), d('2026-10-10', 'medium')], '2026-10-20');
    expect(v.prediction).toMatchObject({ tier: 'typical', basedOn: 0, from: '2026-10-31' });
  });
});

describe('day of cycle and lateness', () => {
  it('counts the day of the cycle from the latest period start', () => {
    expect(buildCycleView([d('2026-12-20', 'medium')], '2026-12-31').dayOfCycle).toBe(12);
  });

  it('has no day of cycle with no period', () => {
    expect(buildCycleView([], '2026-12-31').dayOfCycle).toBeNull();
  });

  it('is late once today is past the end of the range', () => {
    expect(buildCycleView([d('2026-11-01', 'medium')], '2026-12-31').late).toBe(true);
  });

  it('is not late on the last day of the range', () => {
    expect(buildCycleView([d('2026-11-01', 'medium')], '2026-12-06').late).toBe(false);
  });

  it('handles a period running today: in period, counted from its start, predicting the next one', () => {
    const run = buildCycleView(
      [d('2026-11-30', 'medium'), d('2026-12-30', 'heavy'), d('2026-12-31', 'heavy', ['cramps'])],
      '2026-12-31',
    );
    expect(run.today).toMatchObject({ inPeriod: true, todayFlow: 'heavy', todaySymptoms: ['cramps'], tracked: true });
    expect(run.dayOfCycle).toBe(2);
    expect(run.prediction!.from).toBe('2027-01-26');
  });
});

describe('nearPeriod', () => {
  const two = [d('2026-11-22', 'medium'), d('2026-12-20', 'medium')];
  const near = (t: string) => buildCycleView(two, t).today.nearPeriod;

  it('starts five days before the range', () => {
    expect(near('2027-01-08')).toBe(false);
    expect(near('2027-01-09')).toBe(true);
  });

  it('ends two days after the range, so a late period stops saying "due soon"', () => {
    expect(near('2027-01-22')).toBe(true);
    expect(near('2027-01-23')).toBe(false);
  });

  it('covers days one and two of a period', () => {
    expect(near('2026-12-21')).toBe(true);
    expect(near('2026-12-22')).toBe(false);
  });

  it('is all false with nothing logged', () => {
    expect(buildCycleView([], '2026-12-31').today).toEqual({
      tracked: false,
      inPeriod: false,
      todayFlow: null,
      todaySymptoms: [],
      nearPeriod: false,
    });
  });
});

describe('isLoggableDay', () => {
  it('accepts today', () => {
    expect(isLoggableDay('2026-12-31', '2026-12-31')).toBe(true);
  });
  it('refuses a future day', () => {
    expect(isLoggableDay('2027-01-01', '2026-12-31')).toBe(false);
  });
  it('refuses an impossible date', () => {
    expect(isLoggableDay('2026-02-30', '2026-12-31')).toBe(false);
  });
  it('refuses a non-ISO format', () => {
    expect(isLoggableDay('31/12/2026', '2026-12-31')).toBe(false);
  });
});

describe('cycleSummary (Dashboard tile)', () => {
  it('asks for a first period when nothing is logged', async () => {
    const { cycleSummary } = await import('@/lib/engines/cycle-summary');
    expect(cycleSummary(buildCycleView([], '2026-12-31'))).toBe('Log your last period to start');
  });

  it('gives the day and the range', async () => {
    const { cycleSummary } = await import('@/lib/engines/cycle-summary');
    expect(
      cycleSummary(buildCycleView([d('2026-11-22', 'medium'), d('2026-12-20', 'medium')], '2026-12-31')),
    ).toBe('Day 12 of your cycle · next period around 14–20 Jan');
  });

  it('says plainly when a period is later than expected', async () => {
    const { cycleSummary } = await import('@/lib/engines/cycle-summary');
    expect(cycleSummary(buildCycleView([d('2026-11-01', 'medium')], '2026-12-31'))).toBe(
      'Day 61 of your cycle · later than expected',
    );
  });

  it('spans two months with both month names', async () => {
    const { cycleSummary } = await import('@/lib/engines/cycle-summary');
    // one period on 2026-12-01: typical range 22 Dec - 5 Jan
    expect(cycleSummary(buildCycleView([d('2026-12-01', 'medium')], '2026-12-10'))).toBe(
      'Day 10 of your cycle · next period around 22 Dec – 5 Jan',
    );
  });
});

describe('review fixes', () => {
  it('"Period started today" keeps symptoms and a heavier flow already logged today', async () => {
    const { periodStartEntry } = await import('@/lib/engines/cycle');
    expect(periodStartEntry(d('2026-12-31', 'heavy', ['cramps']), '2026-12-31')).toEqual(
      d('2026-12-31', 'heavy', ['cramps']),
    );
    expect(periodStartEntry(d('2026-12-31', null, ['headache']), '2026-12-31')).toEqual(
      d('2026-12-31', 'medium', ['headache']),
    );
    expect(periodStartEntry(d('2026-12-31', 'spotting'), '2026-12-31')).toEqual(d('2026-12-31', 'medium'));
    expect(periodStartEntry(undefined, '2026-12-31')).toEqual(d('2026-12-31', 'medium'));
  });

  it('treats a day with no flow and no symptoms as a clear, not a save', async () => {
    const { isEmptyDay } = await import('@/lib/engines/cycle');
    expect(isEmptyDay(d('2026-12-31', null))).toBe(true);
    expect(isEmptyDay(d('2026-12-31', null, ['acne']))).toBe(false);
    expect(isEmptyDay(d('2026-12-31', 'spotting'))).toBe(false);
  });

  it('words the weight-card line for a period that has started, not "due soon"', async () => {
    const { weightCardCycleNote } = await import('@/lib/engines/cycle');
    const started = buildCycleView([d('2026-12-30', 'heavy'), d('2026-12-31', 'heavy')], '2026-12-31').today;
    expect(started.nearPeriod).toBe(true);
    expect(weightCardCycleNote(started)).toMatch(/has started/);
    expect(weightCardCycleNote(started)).not.toMatch(/due soon/);

    const due = buildCycleView([d('2026-11-22', 'medium'), d('2026-12-20', 'medium')], '2027-01-12').today;
    expect(weightCardCycleNote(due)).toMatch(/due soon/);

    const far = buildCycleView([d('2026-11-22', 'medium'), d('2026-12-20', 'medium')], '2026-12-28').today;
    expect(weightCardCycleNote(far)).toBeNull();
  });
});
