import type { UIMessage } from 'ai';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { buddyReady } from '@/lib/buddy/model';
import type { InterviewStatus } from '@/lib/engines/buddy';

export interface BuddyPageView {
  messages: UIMessage[];
  readAloud: boolean;
  interviewStatus: InterviewStatus;
  /** False when there is no AI key: the screen explains instead of offering a chat that can't answer. */
  aiReady: boolean;
}

/** How much history the screen opens with. Older messages stay stored. */
const SHOWN = 100;

export async function getBuddyPage(): Promise<BuddyPageView> {
  const empty: BuddyPageView = { messages: [], readAloud: false, interviewStatus: 'not_started', aiReady: false };
  if (!supabaseConfigured) return empty;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return empty;

  const [{ data: rows }, { data: state }] = await Promise.all([
    supabase
      .from('buddy_messages')
      .select('id, role, parts')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(SHOWN),
    supabase
      .from('buddy_state')
      .select('interview_status, read_aloud')
      .eq('user_id', auth.user.id)
      .maybeSingle(),
  ]);

  return {
    messages: (rows ?? [])
      .slice()
      .reverse()
      .map((r) => ({ id: r.id as string, role: r.role as 'user' | 'assistant', parts: r.parts as UIMessage['parts'] })),
    readAloud: state?.read_aloud === true,
    interviewStatus: (state?.interview_status as InterviewStatus) ?? 'not_started',
    aiReady: buddyReady(),
  };
}

export interface BuddyMemoryRow {
  id: string;
  fact: string;
  source: 'interview' | 'chat';
}

export async function getBuddyMemories(): Promise<BuddyMemoryRow[]> {
  if (!supabaseConfigured) return [];
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data } = await supabase
    .from('buddy_memories')
    .select('id, fact, source')
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false });
  return (data ?? []).map((r) => ({ id: r.id as string, fact: r.fact as string, source: r.source as 'interview' | 'chat' }));
}
