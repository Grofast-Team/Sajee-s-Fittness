import { describe, expect, it } from 'vitest';
import { planReminderNotifications, type ReminderRule } from '@/lib/engines/reminders';

const rule = (over: Partial<ReminderRule> = {}): ReminderRule => ({
  id: 'rule-1',
  label: 'Take the evening tablets',
  remindAt: '08:00',
  ...over,
});

describe('planReminderNotifications', () => {
  it('converts a local time to the correct UTC instant, for a zone that is not IST', () => {
    // Noon UTC keeps the local date unambiguous in every zone this test
    // could reasonably hit. EST in January is a fixed UTC-05:00 offset -
    // no DST to account for.
    const now = new Date('2026-01-15T12:00:00.000Z');
    const [planned] = planReminderNotifications(
      [rule({ remindAt: '09:00' })],
      'America/New_York',
      now,
    );
    expect(planned.scheduledAt).toBe('2026-01-15T14:00:00.000Z');
  });

  it('still schedules today even when that local time has already passed', () => {
    // 01:30 UTC = 07:00 in Asia/Kolkata (+05:30) - roughly this app's own
    // cron run time. A rule for 06:00 local has already fired by then, but
    // it must still be scheduled for today, not skipped to tomorrow -
    // getInbox's own scheduled_at filter is what decides visibility, not
    // this function.
    const now = new Date('2026-09-19T01:30:00.000Z');
    const [planned] = planReminderNotifications(
      [rule({ remindAt: '06:00' })],
      'Asia/Kolkata',
      now,
    );
    expect(planned.scheduledAt).toBe('2026-09-19T00:30:00.000Z');
    expect(new Date(planned.scheduledAt).getTime()).toBeLessThan(now.getTime());
  });

  it("keys dedupe on the date in the user's own zone, not the server's", () => {
    // This instant is 19 September in UTC but already 20 September in
    // Asia/Kolkata (+05:30 pushes 20:00 UTC to 01:30 the next day there).
    const now = new Date('2026-09-19T20:00:00.000Z');
    const [planned] = planReminderNotifications(
      [rule({ id: 'rule-9' })],
      'Asia/Kolkata',
      now,
    );
    expect(planned.dedupeKey).toBe('reminder:rule-9:2026-09-20');
  });

  it('produces one planned reminder per rule, in order, carrying each label', () => {
    const now = new Date('2026-01-15T12:00:00.000Z');
    const planned = planReminderNotifications(
      [rule({ id: 'a' }), rule({ id: 'b', label: 'Stretch' })],
      'Asia/Kolkata',
      now,
    );
    expect(planned.map((p) => p.ruleId)).toEqual(['a', 'b']);
    expect(planned[1].label).toBe('Stretch');
  });

  it('returns nothing for an empty rule list', () => {
    expect(planReminderNotifications([], 'Asia/Kolkata', new Date())).toHaveLength(0);
  });
});
