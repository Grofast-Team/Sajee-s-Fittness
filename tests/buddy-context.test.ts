import { describe, expect, it } from 'vitest';
import { buildBuddySystem, type BuddyContext } from '@/lib/buddy/context';

const base: BuddyContext = {
  name: 'Sajee',
  nowLocal: 'Saturday 2 January 2027, 7:30 PM',
  profileLines: ['Goal: lose fat slowly'],
  ownWords: [{ question: 'What do you eat?', answer: 'Veg on Tuesdays' }],
  memories: ['Salary comes on the 5th', 'Does not like bitter gourd'],
  todaySpentPaise: 45000,
  todayKcal: 1200,
  recentTopics: ['Petrol'],
  interview: { status: 'done', done: ['routine', 'food', 'money', 'health', 'talking'] },
};

describe('buildBuddySystem', () => {
  it('sets the never-make-them-feel-bad rule and the no-invented-calories rule', () => {
    const s = buildBuddySystem(base);
    expect(s).toMatch(/never shame/i);
    expect(s).toMatch(/never state calorie/i);
  });

  it('knows who it is talking to and what it remembers', () => {
    const s = buildBuddySystem(base);
    expect(s).toContain('Sajee');
    expect(s).toContain('Salary comes on the 5th');
    expect(s).toContain('Does not like bitter gourd');
    expect(s).toContain('Veg on Tuesdays');
    expect(s).toContain('₹450');
    expect(s).toContain('Petrol');
  });

  it('runs the interview only while it is not finished', () => {
    expect(buildBuddySystem(base)).not.toMatch(/INTERVIEW/);
    const running = buildBuddySystem({ ...base, interview: { status: 'in_progress', done: ['food'] } });
    expect(running).toMatch(/INTERVIEW/);
    expect(running).toMatch(/Already covered: food/);
    const paused = buildBuddySystem({ ...base, interview: { status: 'paused', done: [] } });
    expect(paused).toMatch(/paused/i);
    expect(paused).not.toMatch(/INTERVIEW — ask/);
  });

  it('says so when it knows nothing yet', () => {
    expect(buildBuddySystem({ ...base, memories: [] })).toMatch(/nothing saved yet/i);
  });

  it('mentions today\'s totals only when asked, and never talks about limits it was not given', () => {
    const s = buildBuddySystem(base);
    expect(s).toMatch(/only if they ask/i);
    expect(s).not.toMatch(/over a limit/i);
  });
});
