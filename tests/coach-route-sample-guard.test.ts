import { describe, expect, it, vi } from 'vitest';

// A signed-in user with no active plan gets the sample DayView from
// getDayView(). The coach must refuse rather than answer from the sample
// profile's numbers and allergy list (design spec, "Degradation": no chip
// may render a plausible answer from sample data).
vi.mock('@/lib/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/config')>()),
  aiConfigured: true,
  supabaseConfigured: true,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }),
}));
vi.mock('@/lib/data/categories', () => ({ requireCategoryEnabled: async () => ({ ok: true }) }));
vi.mock('@/lib/data/coach', () => ({
  getCoachContext: async () => ({ isSample: true }),
}));
const generateObject = vi.fn();
vi.mock('ai', () => ({ generateObject }));

describe('POST /api/coach for a user without a plan', () => {
  it('answers 409 needs_plan and never calls a model', async () => {
    const { POST } = await import('@/app/api/coach/route');
    const response = await POST(
      new Request('http://localhost/api/coach', { method: 'POST', body: JSON.stringify({ message: 'Can I eat biryani?' }) }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('needs_plan');
    expect(generateObject).not.toHaveBeenCalled();
  });
});
