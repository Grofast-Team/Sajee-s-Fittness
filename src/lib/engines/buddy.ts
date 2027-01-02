/**
 * Buddy's small rules. Pure functions: no database, no AI.
 */

/** The interview's areas, in the order Buddy asks about them. */
export const INTERVIEW_TOPICS = ['routine', 'food', 'money', 'health', 'talking'] as const;
export type InterviewTopic = (typeof INTERVIEW_TOPICS)[number];
export type InterviewStatus = 'not_started' | 'in_progress' | 'paused' | 'done';

export interface InterviewState {
  status: InterviewStatus;
  done: InterviewTopic[];
}

export type InterviewEvent =
  | { type: 'start' }
  | { type: 'topic_done'; topic: InterviewTopic }
  | { type: 'pause' };

export function nextInterviewState(cur: InterviewState, ev: InterviewEvent): InterviewState {
  if (cur.status === 'done') return cur;

  switch (ev.type) {
    case 'start':
      return cur.status === 'not_started' || cur.status === 'paused'
        ? { status: 'in_progress', done: cur.done }
        : cur;
    case 'pause':
      return cur.status === 'in_progress' ? { status: 'paused', done: cur.done } : cur;
    case 'topic_done': {
      const done = cur.done.includes(ev.topic) ? cur.done : [...cur.done, ev.topic];
      const all = INTERVIEW_TOPICS.every((t) => done.includes(t));
      return { status: all ? 'done' : 'in_progress', done };
    }
  }
}

/** Largest spend Buddy will record in one go: ₹10 crore, matching the spends table. */
const MAX_RUPEES = 1_000_000_000;

/** Rupees as said in chat → whole paise. Null for anything that isn't a real amount. */
export function rupeesToPaise(rupees: number): number | null {
  if (!Number.isFinite(rupees) || rupees <= 0 || rupees > MAX_RUPEES) return null;
  const paise = Math.round(rupees * 100);
  return paise > 0 ? paise : null;
}

export function normaliseFact(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ').slice(0, 200);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const factKey = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '').toLowerCase();

/** Same fact, ignoring case, spacing and a trailing full stop. */
export function isDuplicateFact(fact: string, existing: string[]): boolean {
  const key = factKey(fact);
  return existing.some((e) => factKey(e) === key);
}

/** "nethu" / yesterday → the date before today. Dates are YYYY-MM-DD, worked in UTC. */
export function resolveDay(word: 'today' | 'yesterday' | undefined, todayIso: string): string {
  if (word !== 'yesterday') return todayIso;
  const d = new Date(`${todayIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
