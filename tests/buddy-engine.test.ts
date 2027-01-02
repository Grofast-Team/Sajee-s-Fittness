import { describe, expect, it } from 'vitest';
import {
  INTERVIEW_TOPICS,
  isDuplicateFact,
  nextInterviewState,
  normaliseFact,
  resolveDay,
  rupeesToPaise,
} from '@/lib/engines/buddy';

describe('rupeesToPaise', () => {
  it('converts whole and half rupees to whole paise', () => {
    expect(rupeesToPaise(300)).toBe(30000);
    expect(rupeesToPaise(12.5)).toBe(1250);
  });
  it('refuses nothing, negatives, junk and absurd amounts', () => {
    expect(rupeesToPaise(0)).toBeNull();
    expect(rupeesToPaise(-5)).toBeNull();
    expect(rupeesToPaise(Number.NaN)).toBeNull();
    expect(rupeesToPaise(2_000_000_000)).toBeNull();
  });
});

describe('facts', () => {
  it('tidies a fact', () => {
    expect(normaliseFact('  salary comes   on the 5th ')).toBe('Salary comes on the 5th');
    expect(normaliseFact('x'.repeat(250))).toHaveLength(200);
  });
  it('spots the same fact written differently', () => {
    expect(isDuplicateFact('Salary comes on the 5th.', ['salary comes  on the 5th'])).toBe(true);
    expect(isDuplicateFact('Salary comes on the 7th', ['Salary comes on the 5th'])).toBe(false);
  });
});

describe('nextInterviewState', () => {
  const fresh = { status: 'not_started' as const, done: [] };

  it('starts, and finishes once every topic is done', () => {
    let s = nextInterviewState(fresh, { type: 'start' });
    expect(s.status).toBe('in_progress');
    for (const topic of INTERVIEW_TOPICS) s = nextInterviewState(s, { type: 'topic_done', topic });
    expect(s.status).toBe('done');
    expect(s.done).toHaveLength(INTERVIEW_TOPICS.length);
  });

  it('counts a topic once', () => {
    let s = nextInterviewState(fresh, { type: 'start' });
    s = nextInterviewState(s, { type: 'topic_done', topic: 'food' });
    s = nextInterviewState(s, { type: 'topic_done', topic: 'food' });
    expect(s.done).toEqual(['food']);
  });

  it('pauses only a running interview, and resumes with topics kept', () => {
    expect(nextInterviewState(fresh, { type: 'pause' })).toEqual(fresh);
    let s = nextInterviewState(fresh, { type: 'start' });
    s = nextInterviewState(s, { type: 'topic_done', topic: 'money' });
    s = nextInterviewState(s, { type: 'pause' });
    expect(s).toEqual({ status: 'paused', done: ['money'] });
    expect(nextInterviewState(s, { type: 'start' })).toEqual({ status: 'in_progress', done: ['money'] });
  });

  it('never leaves done', () => {
    const done = { status: 'done' as const, done: [...INTERVIEW_TOPICS] };
    expect(nextInterviewState(done, { type: 'start' })).toEqual(done);
    expect(nextInterviewState(done, { type: 'pause' })).toEqual(done);
  });
});

describe('resolveDay', () => {
  it('maps yesterday across a year boundary, defaults to today', () => {
    expect(resolveDay('yesterday', '2027-01-01')).toBe('2026-12-31');
    expect(resolveDay('today', '2027-01-01')).toBe('2027-01-01');
    expect(resolveDay(undefined, '2027-01-01')).toBe('2027-01-01');
  });
});
