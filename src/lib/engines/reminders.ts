/**
 * Turning "6pm in Asia/Kolkata" into the UTC instant a cron job can compare
 * against, and deciding what to raise today about a user's own reminder
 * rules.
 *
 * Pure: no clock read, no I/O, no framework import - the same discipline as
 * the rest of src/lib/engines. `now` is a parameter, not `new Date()`, so
 * the timezone conversion below is exercised by ordinary unit tests rather
 * than real-clock timing.
 */

import { localDate } from '@/lib/local-time';

export interface ReminderRule {
  id: string;
  label: string;
  /** 'HH:MM', 24-hour, in the user's own timezone. */
  remindAt: string;
}

export interface PlannedReminder {
  ruleId: string;
  label: string;
  /** ISO UTC instant: today's occurrence of this rule, in the user's zone. */
  scheduledAt: string;
  /** Identity of the day this fires for, so a second cron run the same day
   *  never raises it twice. */
  dedupeKey: string;
}

/**
 * The UTC instant that reads as `HH:MM` on `dateStr`, in `timezone`.
 *
 * `Intl` can format an instant into a timezone but not the reverse, so this
 * guesses (treats the wall-clock string as if it were already UTC), asks
 * `Intl` what that guess actually reads as in the target zone, and corrects
 * by the difference. It recomputes on every call rather than caching an
 * offset, so a DST transition self-corrects without a special case.
 */
function zonedInstant(dateStr: string, timeStr: string, timezone: string): Date {
  const guess = new Date(`${dateStr}T${timeStr}:00.000Z`);

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(guess);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const readAsUtc = new Date(
      `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}.000Z`,
    );

    const offsetMs = readAsUtc.getTime() - guess.getTime();
    return new Date(guess.getTime() - offsetMs);
  } catch {
    // An unrecognised zone degrades to treating the time as already UTC,
    // rather than throwing and losing the reminder outright.
    return guess;
  }
}

/**
 * What to raise today about a user's own reminder rules.
 *
 * Every rule produces exactly one planned reminder, scheduled for *today's*
 * occurrence of its time - even if that time has already passed today by
 * the time this runs. The cron runs once a day, so pre-computing today's
 * occurrence and letting the existing inbox filter (`scheduled_at <= now`)
 * decide what is visible is simpler than trying to catch every rule at the
 * exact instant it fires.
 */
export function planReminderNotifications(
  rules: ReminderRule[],
  timezone: string,
  now: Date,
): PlannedReminder[] {
  const dateStr = localDate(timezone, now);

  return rules.map((rule) => ({
    ruleId: rule.id,
    label: rule.label,
    scheduledAt: zonedInstant(dateStr, rule.remindAt, timezone).toISOString(),
    dedupeKey: `reminder:${rule.id}:${dateStr}`,
  }));
}
