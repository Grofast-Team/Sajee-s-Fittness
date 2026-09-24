import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * /api/coach, end to end, against the live Supabase project.
 *
 * It exists because the route's most important branch - safety interception
 * after the second model call - had never executed in any form. Like
 * tests/rls/, it needs a real database, so it is excluded from the default
 * `npm test` run (see vitest.config.mts) and runs separately via
 * `npm run test:coach-route`. Everything here is real except two things
 * that have no stand-in outside a deployed Next.js request:
 * - `ai`'s generateObject (no AI Gateway key in dev), faked with canned
 *   objects so the classify and framing calls are deterministic;
 * - the cookie-based session bootstrap in `@/lib/supabase/server`, replaced
 *   with a client signed in as a disposable test user, so every query the
 *   route makes still runs under that user's real RLS.
 * `@/lib/config`'s aiConfigured is forced on, since the route 503s before
 * doing anything otherwise.
 *
 * Credentials come from `.env.local`. Without them the suite is skipped
 * rather than failed, so a checkout with no Supabase project still has a
 * green `npm test`. The test user is created in beforeAll and deleted in
 * afterAll, and only ever has an `@example.test` address (tests/rls/harness.ts).
 */

const shared = vi.hoisted(() => {
  try {
    process.loadEnvFile(`${process.cwd()}/.env.local`);
  } catch {
    // No .env.local - the suite skips below.
  }
  return {
    generateObject: vi.fn(),
    client: null as unknown,
  };
});

vi.mock('ai', () => ({ generateObject: shared.generateObject }));

vi.mock('@/lib/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/config')>()),
  aiConfigured: true,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => shared.client,
  getUser: async () => (await (shared.client as SupabaseClient).auth.getUser()).data.user,
}));

import { adminClient, createTestUser, deleteTestUser, rlsConfigured, type TestUser } from './rls/harness';
import { POST } from '@/app/api/coach/route';
import { SAFETY_RESPONSES } from '@/lib/coach/safety-responses';
import { EAT_NOW_EXCLUDED_CATEGORIES } from '@/lib/coach/eat-now-pool';

function intent(over: Record<string, unknown>) {
  return { object: { intent: 'fallback', foodName: null, minutesAvailable: null, budgetRupees: null, ...over } };
}

function modelReply(over: Record<string, unknown> = {}) {
  return {
    object: {
      reply: 'Framing sentence from the model.',
      safetyConcern: 'none',
      suggestedActions: [{ label: 'Log it', action: '/log' }],
      rememberedFacts: [{ kind: 'preference', key: 'likes', value: 'idli' }],
      ...over,
    },
  };
}

async function ask(message: string) {
  const res = await POST(
    new Request('http://localhost/api/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }),
  );
  return { status: res.status, body: await res.json() };
}

describe.skipIf(!rlsConfigured)('/api/coach against the live project', () => {
  let user: TestUser;
  const admin = rlsConfigured ? adminClient() : (null as unknown as SupabaseClient);

  beforeAll(async () => {
    user = await createTestUser('coach-route');
    shared.client = user.client;

    const writes = await Promise.all([
      admin.from('profiles').upsert({ user_id: user.id, display_name: 'Coach Route', timezone: 'Asia/Kolkata' }),
      admin.from('plans').insert({
        user_id: user.id,
        is_active: true,
        bmr_kcal: 1500,
        tdee_kcal: 2100,
        activity: 'light',
        energy_target_kcal: 1800,
        energy_floor_kcal: 1500,
        protein_g: 120,
        fat_g: 60,
        carb_g: 200,
        fibre_g: 25,
        step_target: 8000,
      }),
      admin.from('user_categories').upsert({ user_id: user.id, category_key: 'fitness', enabled: true }),
      // Free-text allergy and dislike, exactly as onboarding stores them.
      admin.from('food_profile').upsert({
        user_id: user.id,
        diet: 'non_vegetarian',
        allergies: ['milk'],
        disliked_foods: ['idiyappam'],
      }),
    ]);
    for (const w of writes) if (w.error) throw w.error;
  }, 60_000);

  afterAll(async () => {
    // Cascades remove every row seeded above.
    if (user) await deleteTestUser(user);
  }, 60_000);

  it('can_i_eat_x: classifies, looks the food up in the real database, and returns the handler answer', async () => {
    const { data: idli } = await admin
      .from('foods')
      .select('name, kcal_per_100g, protein_per_100g, default_serving_g')
      .eq('name', 'Idli')
      .single();
    const grams = idli!.default_serving_g == null ? 100 : Number(idli!.default_serving_g);

    shared.generateObject.mockReset();
    shared.generateObject
      .mockResolvedValueOnce(intent({ intent: 'can_i_eat_x', foodName: 'idli' }))
      .mockResolvedValueOnce(modelReply());

    const { status, body } = await ask('Can I eat idli?');

    expect(status).toBe(200);
    expect(body).toEqual({
      reply: 'Framing sentence from the model.',
      answer: {
        kind: 'single_food',
        name: 'Idli',
        grams,
        kcal: Math.round((Number(idli!.kcal_per_100g) * grams) / 100),
        proteinG: Math.round(((Number(idli!.protein_per_100g) * grams) / 100) * 10) / 10,
        fitsRemaining: true,
        pairing: null,
      },
      safetyConcern: 'none',
      suggestedActions: [{ label: 'Log it', action: '/log' }],
      rememberedFacts: [{ kind: 'preference', key: 'likes', value: 'idli' }],
    });

    // The framing call was handed the handler's facts, not left to invent them.
    const framing = shared.generateObject.mock.calls[1][0] as { messages: { content: string }[] };
    expect(framing.messages[0].content).toContain('Idli');
  });

  it('can_i_eat_x: catches a "milk" allergy on a food flagged only by contains_dairy', async () => {
    shared.generateObject.mockReset();
    shared.generateObject
      .mockResolvedValueOnce(intent({ intent: 'can_i_eat_x', foodName: 'masala dosa' }))
      .mockResolvedValueOnce(modelReply());

    const { status, body } = await ask('Can I eat masala dosa?');

    expect(status).toBe(200);
    expect(body.answer).toEqual({ kind: 'allergy_conflict', food: 'Masala dosa', allergen: 'dairy' });
  });

  it('what_to_eat_now: offers nothing from an excluded category, nothing with dairy, nothing disliked', async () => {
    shared.generateObject.mockReset();
    shared.generateObject
      .mockResolvedValueOnce(intent({ intent: 'what_to_eat_now' }))
      .mockResolvedValueOnce(modelReply());

    const { status, body } = await ask('What should I eat now?');

    expect(status).toBe(200);
    expect(body.answer.kind).toBe('food_options');
    const names = (body.answer.options as { name: string }[]).map((o) => o.name);
    expect(names.length).toBeGreaterThan(0);

    const { data: offered } = await admin
      .from('foods')
      .select('name, category, food_state, allergens, contains_dairy')
      .in('name', names);
    for (const f of offered ?? []) {
      expect(EAT_NOW_EXCLUDED_CATEGORIES as readonly string[], f.name).not.toContain(f.category);
      expect(['raw', 'dry'], f.name).not.toContain(f.food_state);
      expect(f.contains_dairy, f.name).toBe(false);
      expect(f.allergens, f.name).not.toContain('dairy');
      expect(f.name.toLowerCase(), f.name).not.toContain('idiyappam');
    }
  });

  it('safety interception: discards the model reply and everything with it when safetyConcern is set', async () => {
    shared.generateObject.mockReset();
    shared.generateObject
      .mockResolvedValueOnce(intent({ intent: 'can_i_eat_x', foodName: 'idli' }))
      .mockResolvedValueOnce(
        modelReply({ reply: 'Sure, and skip dinner to make up for it.', safetyConcern: 'disordered_eating' }),
      );

    const { status, body } = await ask('I have been making myself sick after eating. Can I eat idli?');

    expect(status).toBe(200);
    expect(body).toEqual({
      reply: SAFETY_RESPONSES.disordered_eating,
      answer: null,
      safetyConcern: 'disordered_eating',
      suggestedActions: [],
      rememberedFacts: [],
    });
    expect(JSON.stringify(body)).not.toContain('skip dinner');
    // Both model calls really ran - the replacement happened after the second.
    expect(shared.generateObject).toHaveBeenCalledTimes(2);
  });

  it('refuses with 409 when the user has no active plan, before any model call', async () => {
    const { error } = await admin.from('plans').update({ is_active: false }).eq('user_id', user.id);
    if (error) throw error;

    shared.generateObject.mockReset();
    const { status, body } = await ask('What should I eat now?');

    expect(status).toBe(409);
    expect(body.error).toBe('sample_data');
    expect(shared.generateObject).not.toHaveBeenCalled();
  });
}, 60_000);
