import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';

export interface ReminderRuleView {
  id: string;
  label: string;
  /** 'HH:MM' - the stored `time` column comes back as 'HH:MM:SS'. */
  remindAt: string;
  active: boolean;
}

/** This user's own reminder rules, earliest time of day first. */
export async function getReminderRules(): Promise<ReminderRuleView[]> {
  if (!supabaseConfigured) return [];

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  const { data } = await supabase
    .from('reminder_rules')
    .select('id, label, remind_at, active')
    .eq('user_id', auth.user.id)
    .order('remind_at', { ascending: true });

  return (data ?? []).map((r) => ({
    id: r.id as string,
    label: r.label as string,
    remindAt: (r.remind_at as string).slice(0, 5),
    active: r.active as boolean,
  }));
}
