import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser, rlsConfigured, type TestUser } from './harness';

/**
 * Buddy's chat, memories and state are the most personal things in the app:
 * what the owner says to a friend. Each table must be private to its owner.
 */
const suite = rlsConfigured ? describe : describe.skip;

suite('Buddy tables are private', () => {
  let alice: TestUser;
  let bob: TestUser;

  beforeAll(async () => {
    [alice, bob] = await Promise.all([createTestUser('buddy-a'), createTestUser('buddy-b')]);
    const a = alice.client;
    const r1 = await a.from('buddy_messages').insert({
      id: `msg-${alice.id}`,
      user_id: alice.id,
      role: 'user',
      parts: [{ type: 'text', text: 'petrol ku 300 potten' }],
    });
    const r2 = await a.from('buddy_memories').insert({ user_id: alice.id, fact: 'Veg on Tuesdays', source: 'chat' });
    const r3 = await a.from('buddy_state').insert({ user_id: alice.id });
    for (const r of [r1, r2, r3]) expect(r.error).toBeNull();
  }, 60_000);

  afterAll(async () => {
    await Promise.all([alice && deleteTestUser(alice), bob && deleteTestUser(bob)]);
  }, 60_000);

  const tables = ['buddy_messages', 'buddy_memories', 'buddy_state'] as const;

  it('the owner reads their own rows', async () => {
    for (const t of tables) {
      const { data, error } = await alice.client.from(t).select('user_id');
      expect(error, t).toBeNull();
      expect(data, t).toHaveLength(1);
    }
  });

  it('another user sees none of them', async () => {
    for (const t of tables) {
      const { data } = await bob.client.from(t).select('user_id').eq('user_id', alice.id);
      expect(data ?? [], t).toHaveLength(0);
    }
  });

  it("another user cannot write rows in the owner's name", async () => {
    const { error: e1 } = await bob.client
      .from('buddy_memories')
      .insert({ user_id: alice.id, fact: 'planted', source: 'chat' });
    const { error: e2 } = await bob.client.from('buddy_messages').insert({
      id: `msg-planted-${bob.id}`,
      user_id: alice.id,
      role: 'assistant',
      parts: [],
    });
    expect(e1).not.toBeNull();
    expect(e2).not.toBeNull();
  });

  it("another user cannot change or delete the owner's rows", async () => {
    const upd = await bob.client.from('buddy_state').update({ read_aloud: true }).eq('user_id', alice.id).select();
    const del = await bob.client.from('buddy_memories').delete().eq('user_id', alice.id).select();
    expect(upd.data ?? []).toHaveLength(0);
    expect(del.data ?? []).toHaveLength(0);
    const { data } = await alice.client.from('buddy_memories').select('fact');
    expect(data).toHaveLength(1);
  });

  it('rejects an empty memory', async () => {
    const { error } = await alice.client.from('buddy_memories').insert({ user_id: alice.id, fact: '   ', source: 'chat' });
    expect(error).not.toBeNull();
  });
});
