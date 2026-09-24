import { describe, expect, it } from 'vitest';
import {
  EAT_NOW_EXCLUDED_CATEGORIES,
  EAT_NOW_EXCLUDED_STATES,
  eatNowPool,
  type EatNowRow,
} from '@/lib/coach/eat-now-pool';

const row = (over: Partial<EatNowRow> = {}): EatNowRow => ({
  name: 'Idli',
  kcal_per_100g: 130,
  protein_per_100g: 4,
  default_serving_g: 40,
  typical_cost_per_100g: 3,
  allergens: [],
  contains_dairy: false,
  contains_egg: false,
  ...over,
});

describe('eatNowPool', () => {
  it('maps rows into whatToEatNow candidates', () => {
    const [c] = eatNowPool([row()], { allergies: [], dislikes: [] });
    expect(c).toEqual({
      name: 'Idli',
      kcalPer100g: 130,
      proteinPer100g: 4,
      defaultServingG: 40,
      typicalCostPer100g: 3,
    });
  });

  it('drops a food matching an allergy, including through contains_dairy', () => {
    const pool = eatNowPool(
      [row({ name: 'Masala dosa', contains_dairy: true }), row({ name: 'Idli' })],
      { allergies: ['milk'], dislikes: [] },
    );
    expect(pool.map((c) => c.name)).toEqual(['Idli']);
  });

  it('drops a food whose name contains a dislike, case-insensitively', () => {
    const pool = eatNowPool(
      [row({ name: 'Curd rice' }), row({ name: 'Lemon rice' }), row({ name: 'Idli' })],
      { allergies: [], dislikes: ['Curd'] },
    );
    expect(pool.map((c) => c.name)).toEqual(['Lemon rice', 'Idli']);
  });

  it('ignores a blank dislike rather than excluding everything', () => {
    const pool = eatNowPool([row()], { allergies: [], dislikes: ['  '] });
    expect(pool).toHaveLength(1);
  });

  it('excludes cooking fats, condiments and drinks, and raw or dry ingredients, from the query', () => {
    expect(EAT_NOW_EXCLUDED_CATEGORIES).toEqual(expect.arrayContaining(['fat', 'condiment', 'beverage']));
    expect(EAT_NOW_EXCLUDED_STATES).toEqual(expect.arrayContaining(['raw', 'dry']));
  });
});
