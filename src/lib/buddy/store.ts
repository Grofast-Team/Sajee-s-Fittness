import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { insertSpends } from '@/lib/spends/record';
import { logFood } from '@/lib/actions/food';
import { getEnabledCategories } from '@/lib/data/categories';
import { uniqueTopics } from '@/lib/engines/money';
import { localDate } from '@/lib/local-time';
import type { InterviewState, InterviewStatus, InterviewTopic } from '@/lib/engines/buddy';
import type { BuddyStore } from '@/lib/buddy/tools';
import type { BuddyContext } from '@/lib/buddy/context';

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * The real BuddyStore: every call runs as the signed-in owner, so RLS is the
 * backstop for every read and write below.
 */
export function supabaseBuddyStore(supabase: Client, userId: string): BuddyStore {
  return {
    async insertSpend(s) {
      const r = await insertSpends(supabase, userId, [
        { amountPaise: s.amountPaise, category: s.category, topic: s.topic, note: s.note, spentOn: s.spentOn },
      ]);
      return r.ok ? { ok: true, id: r.ids[0] } : r;
    },

    async findFood(query) {
      const { data } = await supabase.rpc('search_foods', { q: query, max_results: 1 });
      const id = (data as { id: string }[] | null)?.[0]?.id;
      if (!id) return null;
      const { data: row } = await supabase.from('foods').select('id, name').eq('id', id).maybeSingle();
      return row ? { id: row.id as string, name: row.name as string } : null;
    },

    async servings(foodId) {
      const { data } = await supabase
        .from('food_servings')
        .select('unit_label, is_default')
        .eq('food_id', foodId)
        .order('unit_label');
      return (data ?? []).map((r) => ({ unitLabel: r.unit_label as string, isDefault: r.is_default === true }));
    },

    async fitnessOn() {
      return (await getEnabledCategories(supabase, userId)).has('fitness');
    },

    async logFood(input) {
      const r = await logFood(input);
      if (!r.ok) return r;
      return r.logId ? { ok: true, logId: r.logId, kcal: r.kcal, proteinG: r.proteinG } : { ok: false, error: 'no_id' };
    },

    async memories() {
      const { data } = await supabase
        .from('buddy_memories')
        .select('fact')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(150);
      return (data ?? []).map((r) => r.fact as string);
    },

    async addMemory(fact, source) {
      await supabase.from('buddy_memories').insert({ user_id: userId, fact, source });
    },

    interviewState: () => readInterview(supabase, userId),

    async saveInterviewState(s) {
      await supabase
        .from('buddy_state')
        .upsert({ user_id: userId, interview_status: s.status, interview_topics_done: s.done });
    },
  };
}

export async function readInterview(supabase: Client, userId: string): Promise<InterviewState> {
  const { data } = await supabase
    .from('buddy_state')
    .select('interview_status, interview_topics_done')
    .eq('user_id', userId)
    .maybeSingle();
  return {
    status: (data?.interview_status as InterviewStatus) ?? 'not_started',
    done: ((data?.interview_topics_done as InterviewTopic[]) ?? []),
  };
}

/** Everything Buddy is told about the owner at the start of each reply. */
export async function loadBuddyContext(supabase: Client, userId: string): Promise<BuddyContext> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, age_years, sex, height_cm, timezone, own_words')
    .eq('user_id', userId)
    .maybeSingle();

  const timezone = (profile?.timezone as string) || 'Asia/Kolkata';
  const today = localDate(timezone);
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);

  const [memories, interview, spendsRes, dayRes, topicsRes] = await Promise.all([
    supabaseBuddyStore(supabase, userId).memories(),
    readInterview(supabase, userId),
    supabase.from('spends').select('amount_paise, category').eq('user_id', userId).eq('spent_on', today),
    supabase.from('daily_logs').select('kcal').eq('user_id', userId).eq('log_date', today).maybeSingle(),
    supabase
      .from('spends')
      .select('topic')
      .eq('user_id', userId)
      .not('topic', 'is', null)
      .gte('spent_on', since)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const ownWordsRaw = (profile?.own_words ?? {}) as Record<string, { question?: string; answer?: string }>;
  const profileLines = [
    profile?.age_years ? `Age ${profile.age_years}` : '',
    profile?.sex ? `Sex ${profile.sex}` : '',
    profile?.height_cm ? `Height ${profile.height_cm} cm` : '',
  ].filter(Boolean);

  const todaySpentPaise = (spendsRes.data ?? [])
    .filter((s) => s.category !== 'savings')
    .reduce((sum, s) => sum + Number(s.amount_paise), 0);

  return {
    name: (profile?.display_name as string) || 'friend',
    nowLocal: new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    profileLines,
    ownWords: Object.values(ownWordsRaw)
      .filter((o) => o?.question && o?.answer)
      .map((o) => ({ question: o.question!, answer: o.answer! })),
    memories,
    todaySpentPaise,
    todayKcal: dayRes.data ? Number(dayRes.data.kcal) : null,
    recentTopics: uniqueTopics((topicsRes.data ?? []).map((r) => r.topic as string)),
    interview,
  };
}

/** Today in the owner's time zone, for tools that default a date. */
export async function ownerToday(supabase: Client, userId: string): Promise<string> {
  const { data } = await supabase.from('profiles').select('timezone').eq('user_id', userId).maybeSingle();
  return localDate((data?.timezone as string) || 'Asia/Kolkata');
}

