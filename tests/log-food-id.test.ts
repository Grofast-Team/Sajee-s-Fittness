import { describe, expect, it, vi } from 'vitest';

// logFood has to hand back the new row's id: Buddy's Undo deletes by it.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/config', async (orig) => ({ ...(await orig<typeof import('@/lib/config')>()), supabaseConfigured: true }));
vi.mock('@/lib/data/categories', () => ({ requireCategoryEnabled: vi.fn(async () => ({ ok: true })) }));

const inserted: unknown[] = [];
const FOOD = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Plain dosa',
  kcal_per_100g: 168,
  protein_per_100g: 3.9,
  carb_per_100g: 29,
  fat_per_100g: 3.7,
  fibre_per_100g: 1,
  food_state: 'cooked',
  typical_cost_per_100g: null,
  is_verified: true,
};

const client = {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  from(table: string) {
    if (table === 'foods') {
      const q = { select: () => q, eq: () => q, single: async () => ({ data: FOOD, error: null }) };
      return q;
    }
    if (table === 'food_logs') {
      return {
        insert(row: unknown) {
          inserted.push(row);
          const q = { select: () => q, single: async () => ({ data: { id: 'log-new' }, error: null }) };
          return q;
        },
      };
    }
    throw new Error(`unexpected table ${table}`);
  },
};
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client }));

describe('logFood', () => {
  it('returns the id of the entry it saved', async () => {
    const { logFood } = await import('@/lib/actions/food');
    const r = await logFood({ foodId: FOOD.id, grams: 150, meal: 'lunch' });
    expect(r).toMatchObject({ ok: true, logId: 'log-new' });
    expect(inserted).toHaveLength(1);
  });
});
