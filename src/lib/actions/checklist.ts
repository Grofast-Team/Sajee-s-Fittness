'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { requireCategoryEnabled } from '@/lib/data/categories';
import { localDate } from '@/lib/local-time';

/**
 * Adding, ticking and removing daily checklist items. Adding is gated on the
 * Checklist category being on; ticking and removing are always allowed, the
 * same asymmetry as reminders.
 */

export type ChecklistResult = { ok: true; message: string } | { ok: false; error: string };

const addSchema = z.object({
  label: z.string().trim().min(1).max(120),
  remindAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
});

const NOT_CONFIGURED: ChecklistResult = { ok: false, error: 'Saving is off on this deployment.' };

function refresh() {
  revalidatePath('/checklist');
  revalidatePath('/dashboard');
}

export async function addChecklistItem(input: unknown): Promise<ChecklistResult> {
  if (!supabaseConfigured) return NOT_CONFIGURED;

  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Enter what to do, and a valid time if you want a reminder.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const guard = await requireCategoryEnabled(supabase, auth.user.id, 'checklist');
  if (!guard.ok) return { ok: false, error: guard.error };

  const { count } = await supabase
    .from('checklist_items')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.user.id);

  const { error } = await supabase.from('checklist_items').insert({
    user_id: auth.user.id,
    label: parsed.data.label,
    remind_at: parsed.data.remindAt,
    position: count ?? 0,
  });
  if (error) {
    console.error('checklist insert failed', error);
    return { ok: false, error: 'We could not save that.' };
  }

  refresh();
  return { ok: true, message: `${parsed.data.label} added.` };
}

export async function setChecklistTick(itemId: string, done: boolean): Promise<ChecklistResult> {
  if (!supabaseConfigured) return NOT_CONFIGURED;

  const id = z.string().uuid().safeParse(itemId);
  if (!id.success) return { ok: false, error: 'Unknown item.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('user_id', auth.user.id)
    .maybeSingle();
  const day = localDate((profile?.timezone as string | null) || 'Asia/Kolkata');

  const { error } = done
    ? await supabase
        .from('checklist_ticks')
        .upsert({ item_id: id.data, user_id: auth.user.id, day }, { onConflict: 'item_id,day', ignoreDuplicates: true })
    : await supabase
        .from('checklist_ticks')
        .delete()
        .eq('item_id', id.data)
        .eq('user_id', auth.user.id)
        .eq('day', day);

  if (error) {
    console.error('checklist tick failed', error);
    return { ok: false, error: 'We could not save that.' };
  }

  refresh();
  return { ok: true, message: done ? 'Done.' : 'Unticked.' };
}

export async function deleteChecklistItem(itemId: string): Promise<ChecklistResult> {
  if (!supabaseConfigured) return NOT_CONFIGURED;

  const id = z.string().uuid().safeParse(itemId);
  if (!id.success) return { ok: false, error: 'Unknown item.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const { error } = await supabase
    .from('checklist_items')
    .delete()
    .eq('id', id.data)
    .eq('user_id', auth.user.id);
  if (error) return { ok: false, error: 'We could not remove that.' };

  refresh();
  return { ok: true, message: 'Removed.' };
}
