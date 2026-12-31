import { describe, expect, it } from 'vitest';
import { formatLocalTime } from '@/lib/engines/local-time';

describe('formatLocalTime', () => {
  it('formats the weekday and 24-hour time in the given zone', () => {
    const now = new Date('2026-01-15T12:00:00.000Z'); // a Thursday
    expect(formatLocalTime(now, 'Asia/Kolkata')).toBe('Thursday 17:30');
  });

  it('rolls over to the next local day near midnight UTC in a zone ahead of it', () => {
    const now = new Date('2026-01-15T20:00:00.000Z'); // 01:30 the next day in Kolkata
    expect(formatLocalTime(now, 'Asia/Kolkata')).toBe('Friday 01:30');
  });

  it('handles a zone behind UTC', () => {
    const now = new Date('2026-01-15T12:00:00.000Z'); // 07:00 in New York (EST, UTC-5, no DST in January)
    expect(formatLocalTime(now, 'America/New_York')).toBe('Thursday 07:00');
  });

  it('degrades to an ISO string rather than throwing on an unrecognised zone', () => {
    const now = new Date('2026-01-15T12:00:00.000Z');
    expect(formatLocalTime(now, 'Not/AZone')).toBe(now.toISOString());
  });
});

describe('localDate', () => {
  it("returns the user's calendar date just after midnight IST", async () => {
    const { localDate } = await import('@/lib/local-time');
    expect(localDate('Asia/Kolkata', new Date('2026-12-30T18:45:00Z'))).toBe('2026-12-31');
  });

  it('returns the previous date in a zone behind UTC', async () => {
    const { localDate } = await import('@/lib/local-time');
    expect(localDate('America/New_York', new Date('2026-12-31T03:00:00Z'))).toBe('2026-12-30');
  });

  it('falls back to the UTC date for an unknown zone', async () => {
    const { localDate } = await import('@/lib/local-time');
    expect(localDate('Not/AZone', new Date('2026-12-31T03:00:00Z'))).toBe('2026-12-31');
  });
});
