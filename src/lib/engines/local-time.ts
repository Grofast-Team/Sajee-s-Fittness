/**
 * Rendering a UTC instant as a weekday and 24-hour time in someone's own
 * timezone, for the coach's grounding block ("Local time: Tuesday 18:40").
 *
 * Recomputes from `now` and `timezone` on every call rather than caching an
 * offset, the same discipline as `src/lib/engines/reminders.ts`.
 */
export function formatLocalTime(now: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('weekday')} ${get('hour')}:${get('minute')}`;
  } catch {
    // An unrecognised zone degrades to an ISO instant rather than throwing
    // and losing the whole grounding block over one bad timezone string.
    return now.toISOString();
  }
}
