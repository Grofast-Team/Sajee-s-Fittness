'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { requireCategoryEnabled } from '@/lib/data/categories';

/**
 * Creating, pausing/resuming and deleting a user's own reminder rules.
 *
 * There is no updateReminder - delete and recreate is the only edit path
 * in this version (design spec section 4). Guard placement mirrors
 * toggleCategory one level down: creating a rule or resuming a paused one
 * extends the category's active state and is gated; pausing and deleting
 * reduce it and are always allowed, the same asymmetry deleteFoodLog and
 * updateFoodLog already establish for Fitness.
 */

export type ReminderResult = { ok: true; message: string } | { ok: false; error: string };

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM.');

const createSchema = z.object({
  label: z.string().trim().min(1).max(120),
  remindAt: timeSchema,
});

function notConfigured(): ReminderResult {
  return {
    ok: false,
    error: 'Supabase is not configured on this deployment, so there is nowhere to save this yet.',
  };
}

export async function createReminder(input: unknown): Promise<ReminderResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Enter a label and a valid time.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const guard = await requireCategoryEnabled(supabase, auth.user.id, 'reminders');
  if (!guard.ok) return { ok: false, error: guard.error };

  const { error } = await supabase.from('reminder_rules').insert({
    user_id: auth.user.id,
    label: parsed.data.label,
    remind_at: parsed.data.remindAt,
  });

  if (error) {
    console.error('reminder insert failed', error);
    return { ok: false, error: 'We could not save that.' };
  }

  revalidatePath('/reminders');
  return { ok: true, message: `${parsed.data.label} added.` };
}

export async function setReminderActive(id: string, active: boolean): Promise<ReminderResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return { ok: false, error: 'Unknown reminder.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  if (active) {
    const guard = await requireCategoryEnabled(supabase, auth.user.id, 'reminders');
    if (!guard.ok) return { ok: false, error: guard.error };
  }

  const { error } = await supabase
    .from('reminder_rules')
    .update({ active, updated_at: new Date().toISOString() })
    .eq('id', parsedId.data)
    .eq('user_id', auth.user.id);

  if (error) return { ok: false, error: 'We could not save that.' };

  revalidatePath('/reminders');
  return { ok: true, message: active ? 'Resumed.' : 'Paused.' };
}

export async function deleteReminder(id: string): Promise<ReminderResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: 'Unknown reminder.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  // The `user_id` filter is belt-and-braces: RLS already prevents deleting
  // someone else's row, and would reject this even without it.
  const { error } = await supabase
    .from('reminder_rules')
    .delete()
    .eq('id', parsed.data)
    .eq('user_id', auth.user.id);

  if (error) return { ok: false, error: 'We could not remove that.' };

  revalidatePath('/reminders');
  return { ok: true, message: 'Removed.' };
}
