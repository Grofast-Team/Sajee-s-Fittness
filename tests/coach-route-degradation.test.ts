import { describe, expect, it, vi } from 'vitest';

// The route must never reach the database or a model when AI is off: the
// Coach page renders <Unavailable>, and the endpoint answers the same way
// rather than producing a plausible reply from sample data (design spec,
// "Degradation").
vi.mock('@/lib/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/config')>()),
  aiConfigured: false,
}));
const createClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient }));

describe('POST /api/coach with AI not configured', () => {
  it('answers 503 ai_unavailable without touching Supabase', async () => {
    const { POST } = await import('@/app/api/coach/route');
    const response = await POST(
      new Request('http://localhost/api/coach', { method: 'POST', body: JSON.stringify({ message: 'What should I eat now?' }) }),
    );
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe('ai_unavailable');
    expect(createClient).not.toHaveBeenCalled();
  });
});
