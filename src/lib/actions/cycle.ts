'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { requireCategoryEnabled } from '@/lib/data/categories';
import { localDate } from '@/lib/local-time';
import { FLOWS, SYMPTOMS, isLoggableDay } from '@/lib/engines/cycle';

/**
 * Logging, clearing and deleting period days.
 *
 * Guard placement follows Reminders: saving a day adds state and is gated on
 * the Cycle category; clearing a day or deleting everything removes state and
 * always works, so someone who has switched Cycle off can still delete their
 * data. Turning the category off never deletes anything by itself.
 */

export type CycleResult = { ok: true; message: string } | { ok: false; error: string };

const saveSchema = z.object({
  day: z.string(),
  flow: z.enum(FLOWS).nullable(),
  symptoms: z.array(z.enum(SYMPTOMS)).max(SYMPTOMS.length),
});

function notConfigured(): CycleResult {
  return {
    ok: false,
    error: 'Supabase is not configured on this deployment, so there is nowhere to save this yet.',
  };
}

function revalidateAll() {
  for (const path of ['/cycle', '/dashboard', '/today', '/progress']) revalidatePath(path);
}

export async function saveCycleDay(input: unknown): Promise<CycleResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'That entry did not look right. Please try again.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const guard = await requireCategoryEnabled(supabase, auth.user.id, 'cycle');
  if (!guard.ok) return { ok: false, error: guard.error };

  const { data: profile } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('user_id', auth.user.id)
    .maybeSingle();
  const today = localDate(profile?.timezone || 'Asia/Kolkata');

  const { day, flow } = parsed.data;
  if (!isLoggableDay(day, today)) {
    return { ok: false, error: "You can't log a day that hasn't happened yet." };
  }

  const symptoms = [...new Set(parsed.data.symptoms)];

  if (flow === null && symptoms.length === 0) {
    const { error } = await supabase.from('cycle_days').delete().eq('user_id', auth.user.id).eq('day', day);
    if (error) return { ok: false, error: 'We could not save that.' };
    revalidateAll();
    return { ok: true, message: 'Cleared.' };
  }

  const { error } = await supabase
    .from('cycle_days')
    .upsert({ user_id: auth.user.id, day, flow, symptoms }, { onConflict: 'user_id,day' });

  if (error) {
    console.error('cycle_days upsert failed', error);
    return { ok: false, error: 'We could not save that.' };
  }

  revalidateAll();
  return { ok: true, message: 'Saved.' };
}

export async function clearCycleDay(day: string): Promise<CycleResult> {
  if (!supabaseConfigured) return notConfigured();

  const parsed = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(day);
  if (!parsed.success) return { ok: false, error: 'Unknown day.' };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  const { error } = await supabase
    .from('cycle_days')
    .delete()
    .eq('user_id', auth.user.id)
    .eq('day', parsed.data);

  if (error) return { ok: false, error: 'We could not remove that.' };

  revalidateAll();
  return { ok: true, message: 'Cleared.' };
}

export async function deleteAllCycleData(): Promise<CycleResult> {
  if (!supabaseConfigured) return notConfigured();

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'You need to be signed in.' };

  // RLS already limits this to the user's own rows; the filter is
  // belt-and-braces, and PostgREST refuses an unfiltered delete anyway.
  const { error } = await supabase.from('cycle_days').delete().eq('user_id', auth.user.id);

  if (error) return { ok: false, error: 'We could not delete your period data.' };

  revalidateAll();
  return { ok: true, message: 'All period data deleted.' };
}
