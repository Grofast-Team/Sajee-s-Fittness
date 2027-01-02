import { NextResponse } from 'next/server';
import {
  convertToModelMessages,
  createIdGenerator,
  stepCountIs,
  streamText,
  validateUIMessages,
  type UIMessage,
} from 'ai';
import { z } from 'zod';
import { supabaseConfigured } from '@/lib/config';
import { createClient } from '@/lib/supabase/server';
import { buildBuddySystem } from '@/lib/buddy/context';
import { buddyTools } from '@/lib/buddy/tools';
import { buddyModel, buddyReady } from '@/lib/buddy/model';
import { KICKOFF, KICKOFF_PROMPT } from '@/lib/buddy/kickoff';
import { loadBuddyContext, ownerToday, supabaseBuddyStore } from '@/lib/buddy/store';

export const maxDuration = 60;

/** How much of the conversation the model sees each turn. */
const HISTORY = 60;
const MAX_TEXT = 1000;

const bodySchema = z.object({
  message: z.object({
    id: z.string().min(1).max(100),
    role: z.literal('user'),
    parts: z.array(z.record(z.string(), z.unknown())).min(1).max(20),
  }),
});

const textOf = (m: { parts: Record<string, unknown>[] }) =>
  m.parts
    .map((p) => (p.type === 'text' && typeof p.text === 'string' ? p.text : ''))
    .join(' ')
    .trim();

export async function POST(req: Request) {
  // No key, no call: the rest of the app works, Buddy says why it can't.
  if (!buddyReady() || !supabaseConfigured) {
    return NextResponse.json({ error: 'ai_unavailable' }, { status: 503 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const incoming = parsed.data.message;
  const said = textOf(incoming);
  if (!said || said.length > MAX_TEXT) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const kickoff = said === KICKOFF;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const userId = auth.user.id;

  const { data: rows } = await supabase
    .from('buddy_messages')
    .select('id, role, parts')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(HISTORY);
  const history: UIMessage[] = (rows ?? [])
    .slice()
    .reverse()
    .map((r) => ({ id: r.id as string, role: r.role as 'user' | 'assistant', parts: r.parts as UIMessage['parts'] }));

  const [ctx, todayIso] = await Promise.all([loadBuddyContext(supabase, userId), ownerToday(supabase, userId)]);
  const memorySource =
    ctx.interview.status === 'not_started' || ctx.interview.status === 'in_progress' ? 'interview' : 'chat';
  const tools = buddyTools({ store: supabaseBuddyStore(supabase, userId), todayIso, memorySource });

  // Rebuilt from the checked text only: whatever else the request carried
  // (made-up tool results, files, links) never reaches the model or the history.
  const userMessage: UIMessage = {
    id: incoming.id,
    role: 'user',
    parts: [{ type: 'text', text: kickoff ? KICKOFF_PROMPT : said }],
  };

  let messages: UIMessage[];
  try {
    messages = await validateUIMessages({
      messages: [...history, userMessage],
      // Same tools; validateUIMessages types them as Tool<unknown, unknown>.
      tools: tools as unknown as NonNullable<Parameters<typeof validateUIMessages>[0]['tools']>,
    });
  } catch {
    // A stored message the current tools can't read should not lock the chat:
    // fall back to just the new message.
    messages = [userMessage];
  }

  const result = streamText({
    model: await buddyModel(),
    system: buildBuddySystem(ctx),
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: stepCountIs(5),
    maxOutputTokens: 600,
  });

  // Keep going if the phone drops the connection, so a saved spend is never
  // left without its message.
  result.consumeStream();

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId: createIdGenerator({ prefix: 'bmsg', size: 16 }),
    onError: () => "I couldn't reply just now — try again.",
    onFinish: async ({ responseMessage }) => {
      // In order, so created_at keeps the conversation's order. The user row is
      // inserted, never upserted: its id comes from the client, and must not be
      // able to overwrite an existing message.
      if (!kickoff) {
        await supabase
          .from('buddy_messages')
          .insert({ id: userMessage.id, user_id: userId, role: 'user', parts: userMessage.parts });
      }
      await supabase
        .from('buddy_messages')
        .upsert({ id: responseMessage.id, user_id: userId, role: 'assistant', parts: responseMessage.parts });
    },
  });
}
