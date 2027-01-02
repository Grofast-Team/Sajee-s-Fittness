import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/config', async (orig) => ({ ...(await orig<typeof import('@/lib/config')>()), supabaseConfigured: true }));

const deleteSpend = vi.hoisted(() => vi.fn(async () => ({ ok: true, message: 'Removed.' })));
const deleteFoodLog = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock('@/lib/actions/money', () => ({ deleteSpend }));
vi.mock('@/lib/actions/food', () => ({ deleteFoodLog }));

type Part = { type: string; toolCallId?: string; output?: Record<string, unknown> };
const db = vi.hoisted(() => ({
  message: null as null | { id: string; parts: Part[] },
  filters: [] as [string, unknown][],
  /** How many reads return nothing first, like a reply not saved yet. */
  missesLeft: 0,
  deletedTables: [] as string[],
}));

const client = {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  from(table: string) {
    const q = {
      select: () => q,
      eq: (col: string, v: unknown) => {
        db.filters.push([col, v]);
        return q;
      },
      maybeSingle: async () => {
        if (db.missesLeft > 0) {
          db.missesLeft -= 1;
          return { data: null };
        }
        return { data: db.message };
      },
      update: (row: { parts: Part[] }) => {
        if (db.message) db.message = { ...db.message, parts: row.parts };
        return q;
      },
      delete: () => {
        db.deletedTables.push(table);
        return q;
      },
      upsert: async () => ({ error: null }),
      then: (ok: (v: { error: null }) => void) => ok({ error: null }),
    };
    return q;
  },
};
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client }));

const SPEND_ID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  deleteSpend.mockClear();
  deleteFoodLog.mockClear();
  db.deletedTables.length = 0;
  db.filters.length = 0;
  db.missesLeft = 0;
  db.message = {
    id: 'bmsg-1',
    parts: [
      { type: 'text' },
      {
        type: 'tool-save_spend',
        toolCallId: 'c-spend',
        output: { kind: 'spend', ok: true, spendId: SPEND_ID, label: 'Petrol', amountPaise: 30000 },
      },
      {
        type: 'tool-save_meal',
        toolCallId: 'c-meal',
        output: { kind: 'meal', ok: true, logId: 'log-1', description: '2 × dosa', kcal: 260 },
      },
    ],
  };
});

describe('undoBuddySave', () => {
  it('removes the spend and marks the card as removed', async () => {
    const { undoBuddySave } = await import('@/lib/actions/buddy');
    const r = await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'c-spend' });
    expect(r).toEqual({ ok: true, message: 'Removed' });
    expect(deleteSpend).toHaveBeenCalledWith(SPEND_ID);
    expect(db.message!.parts[1].output!.undone).toBe(true);
  });

  it("only looks at Buddy's own messages, never the user's", async () => {
    const { undoBuddySave } = await import('@/lib/actions/buddy');
    await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'c-spend' });
    expect(db.filters).toContainEqual(['role', 'assistant']);
  });

  it('removes a meal through the food log', async () => {
    const { undoBuddySave } = await import('@/lib/actions/buddy');
    await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'c-meal' });
    expect(deleteFoodLog).toHaveBeenCalledWith('log-1');
  });

  it('a second Undo does nothing and says so', async () => {
    const { undoBuddySave } = await import('@/lib/actions/buddy');
    await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'c-spend' });
    const again = await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'c-spend' });
    expect(again).toEqual({ ok: true, message: 'Already removed' });
    expect(deleteSpend).toHaveBeenCalledTimes(1);
  });

  it('waits a moment when the reply is still being saved, then undoes', async () => {
    db.missesLeft = 1;
    const { undoBuddySave } = await import('@/lib/actions/buddy');
    const r = await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'c-spend' });
    expect(r).toEqual({ ok: true, message: 'Removed' });
    expect(deleteSpend).toHaveBeenCalledTimes(1);
  });

  it('refuses a card it cannot find', async () => {
    const { undoBuddySave } = await import('@/lib/actions/buddy');
    const r = await undoBuddySave({ messageId: 'bmsg-1', toolCallId: 'nope' });
    expect(r.ok).toBe(false);
    expect(deleteSpend).not.toHaveBeenCalled();
  });
});

describe('clearBuddyChat', () => {
  it('clears the conversation and never touches memories', async () => {
    const { clearBuddyChat } = await import('@/lib/actions/buddy');
    expect(await clearBuddyChat()).toEqual({ ok: true });
    expect(db.deletedTables).toEqual(['buddy_messages']);
  });
});
