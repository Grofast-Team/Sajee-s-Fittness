import type { CycleDay, Flow, Symptom } from '@/lib/engines/cycle';

/**
 * A believable sample history for the Cycle page in sample mode: four periods
 * about four weeks apart, the latest starting twelve days before `today`, with
 * a few symptoms around each. Computed relative to today so the sample never
 * goes stale.
 */
const FLOW_PATTERN: Flow[] = ['heavy', 'heavy', 'medium', 'light', 'light'];
const GAPS = [29, 27, 28]; // days between the four period starts, oldest first

function shift(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function sampleCycleDays(today: string): CycleDay[] {
  const latestStart = shift(today, -11);
  const starts = [latestStart];
  for (const gap of [...GAPS].reverse()) starts.unshift(shift(starts[0], -gap));

  const days: CycleDay[] = [];
  for (const start of starts) {
    days.push({ day: shift(start, -1), flow: null, symptoms: ['bloating'] });
    FLOW_PATTERN.forEach((flow, i) => {
      const symptoms: Symptom[] = i === 0 ? ['cramps', 'low_energy'] : i === 1 ? ['cramps'] : [];
      days.push({ day: shift(start, i), flow, symptoms });
    });
  }
  return days;
}
