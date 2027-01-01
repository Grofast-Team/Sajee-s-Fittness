import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { localClock, localDate } from '@/lib/local-time';
import { previousDay, type ChecklistItem, type ChecklistTick } from '@/lib/engines/checklist';

export interface ChecklistView {
  items: ChecklistItem[];
  /** Ticks for the last ~90 days, enough for the streak. */
  ticks: ChecklistTick[];
  today: string;
  clock: string;
}

const EMPTY: ChecklistView = { items: [], ticks: [], today: '', clock: '00:00' };

/** This user's checklist items, recent ticks, and their local date and time. */
export async function getChecklist(): Promise<ChecklistView> {
  if (!supabaseConfigured) return EMPTY;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return EMPTY;

  const { data: profile } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('user_id', auth.user.id)
    .maybeSingle();
  const timezone = (profile?.timezone as string | null) || 'Asia/Kolkata';
  const now = new Date();
  const today = localDate(timezone, now);

  let since = today;
  for (let i = 0; i < 90; i++) since = previousDay(since);

  const [itemsRes, ticksRes] = await Promise.all([
    supabase
      .from('checklist_items')
      .select('id, label, remind_at, created_at')
      .eq('user_id', auth.user.id)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('checklist_ticks')
      .select('item_id, day')
      .eq('user_id', auth.user.id)
      .gte('day', since),
  ]);

  return {
    items: (itemsRes.data ?? []).map((r) => ({
      id: r.id as string,
      label: r.label as string,
      remindAt: r.remind_at ? (r.remind_at as string).slice(0, 5) : null,
      createdOn: localDate(timezone, new Date(r.created_at as string)),
    })),
    ticks: (ticksRes.data ?? []).map((t) => ({ itemId: t.item_id as string, day: t.day as string })),
    today,
    clock: localClock(timezone, now),
  };
}
