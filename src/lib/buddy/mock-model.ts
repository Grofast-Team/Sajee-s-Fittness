import { simulateReadableStream } from 'ai';
import { MockLanguageModelV3 } from 'ai/test';
import { KICKOFF_PROMPT } from '@/lib/buddy/kickoff';

/**
 * A pretend Buddy for tests and local runs (BUDDY_MOCK=1). It reads the last
 * thing said and answers the way the real model is asked to:
 *   "petrol" + a number  → save_spend
 *   "<n> dosa"           → save_meal
 *   both                 → both
 *   "remember …"         → remember
 *   the opening kickoff  → interview_progress start, then a question
 *   anything else        → "Seri!"
 *   "__fail__"           → throws, like a gateway error
 * After a tool has run it just confirms in words.
 */

type Chunk = Record<string, unknown>;

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const text = (t: string): Chunk[] => [
  { type: 'text-start', id: 'm' },
  { type: 'text-delta', id: 'm', delta: t },
  { type: 'text-end', id: 'm' },
];
const call = (id: string, toolName: string, input: unknown): Chunk => ({
  type: 'tool-call',
  toolCallId: id,
  toolName,
  input: JSON.stringify(input),
});
const finish = (reason: 'stop' | 'tool-calls'): Chunk => ({
  type: 'finish',
  finishReason: { unified: reason, raw: undefined },
  usage,
});


function plan(said: string): Chunk[] {
  const s = said.toLowerCase();
  if (said === KICKOFF_PROMPT) {
    return [call('c-start', 'interview_progress', { event: 'start' }), finish('tool-calls')];
  }
  if (s.startsWith('remember ')) {
    return [call('c-mem', 'remember', { fact: said.slice(9) }), finish('tool-calls')];
  }
  const calls: Chunk[] = [];
  const dosa = s.match(/(\d+)\s*dosa/);
  if (dosa) calls.push(call('c-meal', 'save_meal', { food: 'dosa', count: Number(dosa[1]) }));
  if (s.includes('petrol')) {
    const nums = [...s.matchAll(/\d+/g)].map((m) => ({ n: Number(m[0]), at: m.index ?? 0 }));
    const amount = nums.filter((x) => !dosa || x.at !== (dosa.index ?? -1)).at(-1);
    if (amount) calls.push(call('c-spend', 'save_spend', { amountRupees: amount.n, topic: 'Petrol' }));
  }
  if (calls.length) return [...calls, finish('tool-calls')];
  return [...text('Seri!'), finish('stop')];
}

export function scriptedBuddyModel() {
  return new MockLanguageModelV3({
    doStream: async ({ prompt }) => {
      const last = prompt.at(-1);
      let chunks: Chunk[];
      if (last?.role === 'tool') {
        const started = JSON.stringify(last.content).includes('interview');
        chunks = [...text(started ? 'Vanakkam! Eppo usually ezhundhuduveenga?' : 'Seri! Saved it 👍'), finish('stop')];
      } else {
        const said =
          last?.role === 'user'
            ? last.content.map((p) => (p.type === 'text' ? p.text : '')).join(' ').trim()
            : '';
        // Lets tests see what the owner gets when the real model errors.
        if (said === '__fail__') throw new Error('scripted model failure');
        chunks = plan(said);
      }
      // The chunk objects follow the provider stream spec; the cast keeps this
      // file free of the provider package's internal types.
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) };
    },
  });
}
