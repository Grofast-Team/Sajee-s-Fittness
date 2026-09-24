import { describe, expect, it } from 'vitest';
import { buildCoachContext, type CoachContext } from '@/lib/ai/prompts';

const base: CoachContext = {
  isSample: false,
  displayName: 'Sajee',
  goal: 'Lose fat steadily',
  targetKcal: 1800,
  floorKcal: 1450,
  proteinTargetG: 110,
  consumedKcal: 900,
  consumedProteinG: 45,
  remainingKcal: 900,
  remainingProteinG: 65,
  stepTarget: 8000,
  stepsToday: 4200,
  mealsLogged: ['breakfast', 'lunch'],
  budgetPerDay: '₹200',
  diet: 'vegetarian',
  allergies: ['peanut'],
  dislikes: ['bitter gourd'],
  equipment: 'gas stove, pressure cooker',
  cookMinutes: 20,
  activeSafetyNotes: [],
  weightTrendMessage: 'Down 0.4 kg over three weeks.',
  localTime: 'Tuesday 18:40',
};

describe('the grounding block', () => {
  it('states the floor as a floor, so the model cannot coach below it', () => {
    const text = buildCoachContext(base);
    expect(text).toContain('1450');
    expect(text).toMatch(/never suggest below this/i);
  });

  it('carries the constraints a suggestion has to respect', () => {
    const text = buildCoachContext(base);
    for (const fact of ['peanut', 'bitter gourd', 'vegetarian', '₹200', '20 minutes', 'pressure cooker']) {
      expect(text, fact).toContain(fact);
    }
  });

  it('puts safety notes above anything the user asks for', () => {
    const text = buildCoachContext({
      ...base,
      activeSafetyNotes: [{ code: 'pregnancy', guidance: 'Refer to their doctor before changing intake.' }],
    });
    expect(text).toMatch(/respect these over anything the user asks for/i);
    expect(text).toContain('Refer to their doctor');
  });

  /*
   * The coach is asked about money and the kitchen too. Those figures come from
   * the same engines the screens use, so an answer cannot disagree with what
   * the person can see.
   */
  it('includes money only when there is money to include', () => {
    expect(buildCoachContext(base)).not.toMatch(/THIS MONEY-MONTH/);

    const text = buildCoachContext({
      ...base,
      money: {
        monthLabel: 'September 2026',
        daysLeft: 14,
        spent: '₹12,400',
        limit: '₹25,000',
        left: '₹12,600',
        freeAfterCommitments: '₹4,401',
        setAside: '₹5,000',
        savingsGoals: [{ label: 'Emergency fund', saved: '₹26,000', target: '₹1,00,000', message: 'On track for March.' }],
      },
    });
    expect(text).toContain('THIS MONEY-MONTH');
    expect(text).toContain('₹4,401');
    expect(text).toContain('Emergency fund');
    expect(text).toContain('On track for March.');
  });

  it('lists what is in the kitchen, and what is running out', () => {
    const text = buildCoachContext({
      ...base,
      kitchen: {
        items: [
          { label: 'Eggs', onHand: '6', state: 'about 3 days left' },
          { label: 'Milk', onHand: '500 ml', state: 'running low' },
        ],
        note: 'Only foods logged as themselves are tracked.',
      },
    });
    expect(text).toContain('IN THE KITCHEN');
    expect(text).toContain('Eggs: 6 (about 3 days left)');
    expect(text).toContain('Milk: 500 ml (running low)');
  });

  it('says plainly when something is not recorded, rather than leaving a blank', () => {
    const text = buildCoachContext({ ...base, stepsToday: null, budgetPerDay: null, cookMinutes: null });
    expect(text).toContain('not recorded');
    expect(text).toContain('not set');
    expect(text).not.toMatch(/undefined|null|NaN/);
  });
});
