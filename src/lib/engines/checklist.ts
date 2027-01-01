/**
 * The daily checklist: progress, streak, and which items are due a reminder.
 *
 * Pure: no clock read, no I/O. Callers pass the user's local date
 * ('YYYY-MM-DD') and local clock ('HH:MM') from src/lib/local-time.
 */

export interface ChecklistItem {
  id: string;
  label: string;
  /** 'HH:MM' in the user's timezone, or null for no reminder. */
  remindAt: string | null;
  /** The local date the item was added, 'YYYY-MM-DD'. */
  createdOn: string;
}

export interface ChecklistTick {
  itemId: string;
  /** Local date, 'YYYY-MM-DD'. */
  day: string;
}

/** The items ticked on `day`. */
export function tickedOn(ticks: ChecklistTick[], day: string): Set<string> {
  return new Set(ticks.filter((t) => t.day === day).map((t) => t.itemId));
}

export function progress(items: ChecklistItem[], ticked: Set<string>): { done: number; total: number } {
  return { done: items.filter((i) => ticked.has(i.id)).length, total: items.length };
}

/**
 * Items whose reminder time has come today and that are still unticked,
 * earliest first.
 */
export function dueUnticked(
  items: ChecklistItem[],
  ticked: Set<string>,
  clock: string,
): ChecklistItem[] {
  return items
    .filter((i) => i.remindAt !== null && i.remindAt <= clock && !ticked.has(i.id))
    .sort((a, b) => (a.remindAt! < b.remindAt! ? -1 : a.remindAt! > b.remindAt! ? 1 : 0));
}

/** The calendar day before 'YYYY-MM-DD'. */
export function previousDay(day: string): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Consecutive complete days. A day is complete when every item that existed
 * on it was ticked (and at least one item existed). Today counts only once it
 * is complete; an incomplete today does not break a streak that ran to
 * yesterday, because the day is not over yet.
 */
export function streak(items: ChecklistItem[], ticks: ChecklistTick[], today: string): number {
  if (items.length === 0) return 0;

  const byDay = new Map<string, Set<string>>();
  for (const t of ticks) {
    if (!byDay.has(t.day)) byDay.set(t.day, new Set());
    byDay.get(t.day)!.add(t.itemId);
  }

  const complete = (day: string) => {
    const existing = items.filter((i) => i.createdOn <= day);
    if (existing.length === 0) return false;
    const done = byDay.get(day) ?? new Set<string>();
    return existing.every((i) => done.has(i.id));
  };

  let day = complete(today) ? today : previousDay(today);
  let count = 0;
  // Bounded: a streak longer than the tick history loaded is not knowable.
  for (let i = 0; i < 400 && complete(day); i++) {
    count++;
    day = previousDay(day);
  }
  return count;
}
