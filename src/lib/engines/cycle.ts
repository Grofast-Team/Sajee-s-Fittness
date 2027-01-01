/**
 * The period tracker's arithmetic.
 *
 * Input is the user's logged days (one per date, flow and symptoms) plus
 * today's local date as 'YYYY-MM-DD'. Everything else - periods, cycle
 * lengths, the next-period range, "is a period near?" - is derived here and
 * never stored. See docs/superpowers/specs/2026-12-31-cycle-tracker-design.md,
 * section 2.
 *
 * Pure: no I/O, no clock. Dates are handled as calendar strings, and the only
 * Date objects built are UTC midnights used for day counting.
 *
 * Deliberately absent: any fertile-window, ovulation or "safe day" estimate.
 * Calendar maths is not reliable enough for the use people make of those.
 */

export const FLOWS = ['spotting', 'light', 'medium', 'heavy'] as const;
export const SYMPTOMS = ['cramps', 'bloating', 'headache', 'low_energy', 'mood', 'acne'] as const;
export type Flow = (typeof FLOWS)[number];
export type Symptom = (typeof SYMPTOMS)[number];

export const SYMPTOM_LABELS: Record<Symptom, string> = {
  cramps: 'Cramps',
  bloating: 'Bloating',
  headache: 'Headache',
  low_energy: 'Low energy',
  mood: 'Mood changes',
  acne: 'Acne',
};

/** Cycles outside this range are almost always a missed or extra log. They
 *  are still shown, but left out of the prediction. */
export const MIN_COUNTED_DAYS = 15;
export const MAX_COUNTED_DAYS = 60;
export const MAX_CYCLES_USED = 6;
export const TYPICAL_MIN_DAYS = 21;
export const TYPICAL_MAX_DAYS = 35;
export const ROUGH_SPREAD_DAYS = 3;
export const MIN_SPREAD_DAYS = 2;
export const PERSONAL_AFTER_CYCLES = 3;
export const NEAR_BEFORE_DAYS = 5;
export const NEAR_AFTER_RANGE_DAYS = 2;

export interface CycleDay {
  day: string;
  flow: Flow | null;
  symptoms: Symptom[];
}

export interface Period {
  start: string;
  end: string;
}

export interface CycleLength {
  start: string;
  days: number;
  counted: boolean;
}

export interface Prediction {
  from: string;
  to: string;
  tier: 'typical' | 'rough' | 'personal';
  /** Counted cycles the range was worked out from. */
  basedOn: number;
}

export interface CycleToday {
  /** At least one period logged. */
  tracked: boolean;
  inPeriod: boolean;
  todayFlow: Flow | null;
  todaySymptoms: Symptom[];
  nearPeriod: boolean;
}

export interface CycleView {
  /** Oldest first. */
  periods: Period[];
  /** Every completed cycle, oldest first. */
  cycles: CycleLength[];
  prediction: Prediction | null;
  dayOfCycle: number | null;
  late: boolean;
  today: CycleToday;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

function toUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function addDays(day: string, n: number): string {
  return new Date(toUtc(day) + n * MS_PER_DAY).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY);
}

const isBleeding = (flow: Flow | null) => flow === 'light' || flow === 'medium' || flow === 'heavy';

/**
 * Runs of light, medium or heavy days. Spotting alone never starts a period,
 * and a single gap day (unlogged, or spotting) inside a run does not end it,
 * because a light day mid-period is commonly skipped when logging.
 */
export function findPeriods(days: CycleDay[]): Period[] {
  const bleeding = days
    .filter((d) => isBleeding(d.flow))
    .map((d) => d.day)
    .sort();

  const periods: Period[] = [];
  for (const day of bleeding) {
    const last = periods[periods.length - 1];
    if (last && daysBetween(last.end, day) <= 2) {
      last.end = day;
    } else {
      periods.push({ start: day, end: day });
    }
  }
  return periods;
}

function predict(latestStart: string, cycles: CycleLength[]): Prediction {
  const used = cycles.filter((c) => c.counted).slice(-MAX_CYCLES_USED);

  if (used.length === 0) {
    return {
      from: addDays(latestStart, TYPICAL_MIN_DAYS),
      to: addDays(latestStart, TYPICAL_MAX_DAYS),
      tier: 'typical',
      basedOn: 0,
    };
  }

  const lengths = used.map((c) => c.days);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const personal = used.length >= PERSONAL_AFTER_CYCLES;

  let spread = ROUGH_SPREAD_DAYS;
  if (personal) {
    const sd = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length);
    spread = Math.max(MIN_SPREAD_DAYS, Math.round(sd));
  }

  const centre = Math.round(mean);
  return {
    from: addDays(latestStart, centre - spread),
    to: addDays(latestStart, centre + spread),
    tier: personal ? 'personal' : 'rough',
    basedOn: used.length,
  };
}

export function buildCycleView(days: CycleDay[], today: string): CycleView {
  const periods = findPeriods(days);

  const cycles: CycleLength[] = [];
  for (let i = 0; i + 1 < periods.length; i++) {
    const length = daysBetween(periods[i].start, periods[i + 1].start);
    cycles.push({
      start: periods[i].start,
      days: length,
      counted: length >= MIN_COUNTED_DAYS && length <= MAX_COUNTED_DAYS,
    });
  }

  const latest = periods[periods.length - 1] ?? null;
  const prediction = latest ? predict(latest.start, cycles) : null;
  const dayOfCycle = latest ? daysBetween(latest.start, today) + 1 : null;
  const late = prediction !== null && today > prediction.to;

  const todayEntry = days.find((d) => d.day === today);
  const inPeriod = periods.some((p) => p.start <= today && today <= p.end);

  const inWindow =
    prediction !== null &&
    today >= addDays(prediction.from, -NEAR_BEFORE_DAYS) &&
    today <= addDays(prediction.to, NEAR_AFTER_RANGE_DAYS);
  const earlyInPeriod = dayOfCycle === 1 || dayOfCycle === 2;

  return {
    periods,
    cycles,
    prediction,
    dayOfCycle,
    late,
    today: {
      tracked: periods.length > 0,
      inPeriod,
      todayFlow: todayEntry?.flow ?? null,
      todaySymptoms: todayEntry?.symptoms ?? [],
      nearPeriod: inWindow || earlyInPeriod,
    },
  };
}

/** A real calendar date, written YYYY-MM-DD, that is not after today. */
export function isLoggableDay(day: string, today: string): boolean {
  if (!ISO_DAY.test(day)) return false;
  if (addDays(day, 0) !== day) return false; // 2026-02-30 rolls over to March
  return day <= today;
}

/** A day with no flow and no symptoms: saving it means clearing it. */
export function isEmptyDay(entry: CycleDay): boolean {
  return entry.flow === null && entry.symptoms.length === 0;
}

/**
 * What "Period started today" saves. It must not erase what is already
 * logged for today: symptoms are kept, and a light/medium/heavy flow already
 * set stays as it is. Only no flow or spotting becomes medium.
 */
export function periodStartEntry(existing: CycleDay | undefined, today: string): CycleDay {
  const flow = existing?.flow && existing.flow !== 'spotting' ? existing.flow : 'medium';
  return { day: today, flow, symptoms: existing?.symptoms ?? [] };
}

/** The Today weight card's period line, or null. Days 1–2 of a period count
 *  as "near", so the wording has to say it has started rather than "due soon". */
export function weightCardCycleNote(today: CycleToday): string | null {
  if (!today.nearPeriod) return null;
  if (today.inPeriod) {
    return 'Your period has started. Water weight often rises around now and passes on its own; the trend line already smooths most of it out.';
  }
  return 'Your period is due soon. Water weight often rises in the days around it and passes on its own; the trend line already smooths most of it out.';
}
