import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { getEnabledCategories } from '@/lib/data/categories';
import { localDate } from '@/lib/local-time';
import { sampleCycleDays } from '@/lib/sample-cycle';
import {
  buildCycleView,
  type CycleDay,
  type CycleToday,
  type CycleView,
  type Flow,
  type Symptom,
} from '@/lib/engines/cycle';

/**
 * The signed-in user's period data, run through the cycle engine.
 *
 * Never imported by the AI coach (enforced by tests/coach-no-cycle-data.test.ts):
 * period data stays out of anything sent to a model.
 */

export interface CycleData extends CycleView {
  days: CycleDay[];
  /** The user's local date, 'YYYY-MM-DD'. */
  todayDate: string;
  isSample: boolean;
  /** Cycle switched on in Profile. Off: past days still show and can be
   *  cleared or deleted, but nothing new can be logged. */
  enabled: boolean;
}

const DEFAULT_TZ = 'Asia/Kolkata';
/** Six cycles plus room to browse the calendar back a year. */
const HISTORY_DAYS = 400;

function sample(): CycleData {
  const todayDate = localDate(DEFAULT_TZ);
  const days = sampleCycleDays(todayDate);
  return { ...buildCycleView(days, todayDate), days, todayDate, isSample: true, enabled: false };
}

function since(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

async function loadForUser(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<{ days: CycleDay[]; todayDate: string }> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('user_id', userId)
    .maybeSingle();
  const todayDate = localDate(profile?.timezone || DEFAULT_TZ);

  const { data, error } = await supabase
    .from('cycle_days')
    .select('day, flow, symptoms')
    .eq('user_id', userId)
    .gte('day', since(todayDate, HISTORY_DAYS))
    .order('day', { ascending: true });

  if (error) console.error('cycle_days read failed', error);

  const days = (data ?? []).map((r) => ({
    day: r.day as string,
    flow: (r.flow as Flow | null) ?? null,
    symptoms: (r.symptoms as Symptom[] | null) ?? [],
  }));
  return { days, todayDate };
}

/** For the Cycle page and the Dashboard. Falls back to a sample history when
 *  there is no Supabase or no session. */
export async function getCycleData(): Promise<CycleData> {
  if (!supabaseConfigured) return sample();

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return sample();

  const [{ days, todayDate }, categories] = await Promise.all([
    loadForUser(supabase, auth.user.id),
    getEnabledCategories(supabase, auth.user.id),
  ]);
  return {
    ...buildCycleView(days, todayDate),
    days,
    todayDate,
    isSample: false,
    enabled: categories.has('cycle'),
  };
}

/** For the Today and Progress links. Null unless a signed-in user has Cycle
 *  switched on - never sample data, so a sample cycle can't leak into
 *  someone's fitness screens. */
export async function getCycleToday(): Promise<CycleToday | null> {
  if (!supabaseConfigured) return null;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const enabled = await getEnabledCategories(supabase, auth.user.id);
  if (!enabled.has('cycle')) return null;

  const { days, todayDate } = await loadForUser(supabase, auth.user.id);
  return buildCycleView(days, todayDate).today;
}
