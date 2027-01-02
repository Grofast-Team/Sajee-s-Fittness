'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { supabaseConfigured } from '@/lib/config';
import { createClient } from '@/lib/supabase/server';
import { deleteSpend } from '@/lib/actions/money';
import { deleteFoodLog } from '@/lib/actions/food';

/**
 * Buddy's buttons: Undo on a saved card, Clear chat, Forget a memory, and
 * the read-aloud switch. Each acts only on the signed-in owner's rows.
 */

type Part = { type: string; toolCallId?: string; output?: Record<string, unknown> };

async function owner() {
  if (!supabaseConfigured) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? { supabase, userId: data.user.id } : null;
}

const undoSchema = z.object({
  messageId: z.string().min(1).max(100),
  toolCallId: z.string().min(1).max(200),
});

export async function undoBuddySave(
  input: unknown,
): Promise<{ ok: true; message: 'Removed' | 'Already removed' } | { ok: false; error: string }> {
  const parsed = undoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'We could not find that.' };
  const me = await owner();
  if (!me) return { ok: false, error: 'You need to be signed in.' };

  const read = () =>
    me.supabase
      .from('buddy_messages')
      .select('id, parts')
      .eq('id', parsed.data.messageId)
      .eq('user_id', me.userId)
      // Only Buddy's replies carry real tool results.
      .eq('role', 'assistant')
      .maybeSingle();
  let { data: msg } = await read();
  if (!msg) {
    // The reply is saved just after it finishes streaming; an Undo tapped the
    // instant the card appears can arrive first. Wait a moment, look once more.
    await new Promise((r) => setTimeout(r, 1000));
    ({ data: msg } = await read());
  }
  const parts = (msg?.parts as Part[] | undefined) ?? [];
  const index = parts.findIndex(
    (p) =>
      p.toolCallId === parsed.data.toolCallId &&
      (p.type === 'tool-save_spend' || p.type === 'tool-save_meal') &&
      p.output?.ok === true,
  );
  if (index === -1) return { ok: false, error: 'We could not find that.' };

  const out = parts[index].output!;
  if (out.undone === true) return { ok: true, message: 'Already removed' };

  const removed =
    out.kind === 'spend'
      ? await deleteSpend(String(out.spendId))
      : await deleteFoodLog(String(out.logId));
  if (!removed.ok) return { ok: false, error: "We couldn't remove that. Try again." };

  const next = parts.map((p, i) => (i === index ? { ...p, output: { ...out, undone: true } } : p));
  await me.supabase
    .from('buddy_messages')
    .update({ parts: next })
    .eq('id', parsed.data.messageId)
    .eq('user_id', me.userId);

  revalidatePath('/buddy');
  revalidatePath(out.kind === 'spend' ? '/money' : '/food');
  return { ok: true, message: 'Removed' };
}

/** Empties the conversation. What Buddy knows stays: only the memory page removes that. */
export async function clearBuddyChat(): Promise<{ ok: boolean }> {
  const me = await owner();
  if (!me) return { ok: false };
  const { error } = await me.supabase.from('buddy_messages').delete().eq('user_id', me.userId);
  revalidatePath('/buddy');
  return { ok: !error };
}

export async function deleteBuddyMemory(id: unknown): Promise<{ ok: boolean }> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const me = await owner();
  if (!me) return { ok: false };
  const { error } = await me.supabase
    .from('buddy_memories')
    .delete()
    .eq('id', id as string)
    .eq('user_id', me.userId);
  revalidatePath('/buddy/memory');
  return { ok: !error };
}

export async function setReadAloud(on: unknown): Promise<{ ok: boolean }> {
  if (typeof on !== 'boolean') return { ok: false };
  const me = await owner();
  if (!me) return { ok: false };
  const { error } = await me.supabase.from('buddy_state').upsert({ user_id: me.userId, read_aloud: on });
  revalidatePath('/buddy');
  return { ok: !error };
}
