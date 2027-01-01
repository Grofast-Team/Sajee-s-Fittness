import Link from 'next/link';
import { ChevronRight, Plus } from 'lucide-react';
import { Panel, PageHeader } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { getEnabledCategories } from '@/lib/data/categories';
import { visibleCategories } from '@/lib/engines/categories';
import { getMoneyMonth } from '@/lib/data/money';
import { formatRupees } from '@/lib/engines/money';
import { getDayView } from '@/lib/data/day';
import { getCycleData } from '@/lib/data/cycle';
import { cycleSummary } from '@/lib/engines/cycle-summary';
import { CategoryBadge } from '@/components/category-icon';
import { Inbox } from '@/components/inbox';
import { getInbox } from '@/lib/data/notifications';
import { getReminderRules } from '@/lib/data/reminders';
import { getChecklist } from '@/lib/data/checklist';
import { dueUnticked, progress, tickedOn, type ChecklistItem } from '@/lib/engines/checklist';
import { ChecklistDue } from '@/components/checklist-panel';

export const metadata = { title: 'Dashboard — My Buddy' };

/**
 * The generic home screen.
 *
 * One tile per enabled top-level category, each with a live one-line
 * summary computed from data that already exists elsewhere in the app -
 * no new engine, since a summary is not a calculation this screen owns,
 * it is a fact borrowed from the screen that does. Sub-features (Coach)
 * do not get their own tile here, matching Profile's own rule that a
 * sub-feature has no independent presence outside its parent.
 */
export default async function DashboardPage() {
  let enabledKeys = new Set<string>();

  if (supabaseConfigured) {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      enabledKeys = new Set(await getEnabledCategories(supabase, auth.user.id));
    }
  }

  const categories = visibleCategories(enabledKeys).filter((c) => !c.parentKey);

  const summaries: Record<string, string> = {};
  if (enabledKeys.has('money')) {
    const money = await getMoneyMonth();
    summaries.money = `${formatRupees(money.summary.totalPaise)} spent this month`;
  }
  if (enabledKeys.has('fitness')) {
    const day = await getDayView();
    summaries.fitness = `${Math.max(0, day.remaining.kcalRemaining).toLocaleString()} kcal remaining today`;
  }
  if (enabledKeys.has('cycle')) {
    summaries.cycle = cycleSummary(await getCycleData());
  }
  if (enabledKeys.has('reminders')) {
    const active = (await getReminderRules()).filter((r) => r.active).length;
    summaries.reminders =
      active === 0 ? 'No reminders set' : `${active} daily reminder${active === 1 ? '' : 's'}`;
  }

  let checklistDue: ChecklistItem[] = [];
  if (enabledKeys.has('checklist')) {
    const view = await getChecklist();
    const ticked = tickedOn(view.ticks, view.today);
    const { done, total } = progress(view.items, ticked);
    summaries.checklist = total === 0 ? 'Add your daily items' : `${done} of ${total} done today`;
    checklistDue = dueUnticked(view.items, ticked, view.clock);
  }

  // Reminders and bill alerts land here as well as on Today: Today is a
  // Fitness screen, and someone with Fitness off would otherwise never see
  // a reminder at all.
  const inbox = await getInbox();

  return (
    <>
      <PageHeader title="Dashboard" />

      {checklistDue.length > 0 ? (
        <div className="mb-5">
          <ChecklistDue items={checklistDue} />
        </div>
      ) : null}

      <div className="mb-5">
        <Inbox items={inbox} />
      </div>

      {categories.length === 0 ? (
        <Panel feature>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
            Nothing is set up yet.
          </p>
          <Link
            href="/profile"
            className="mt-4 inline-flex min-h-11 items-center px-4 text-sm font-semibold"
            style={{ background: 'var(--primary)', color: 'var(--on-primary)', borderRadius: '999px' }}
          >
            Set up your first category
          </Link>
        </Panel>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => (
            <li key={c.key}>
              <Link
                href={c.route}
                className="group flex h-full min-h-[8.5rem] flex-col border p-5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 motion-reduce:transform-none"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--line)',
                  borderRadius: 'var(--radius-card)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <span className="flex items-start justify-between">
                  <CategoryBadge categoryKey={c.key} icon={c.icon} />
                  <ChevronRight
                    size={18}
                    aria-hidden
                    className="mt-1 transition-transform duration-200 group-hover:translate-x-0.5"
                    style={{ color: 'var(--fg-subtle)' }}
                  />
                </span>
                <span className="display mt-4 text-[19px]">{c.label}</span>
                <span className="mt-1 text-sm leading-snug" style={{ color: 'var(--fg-muted)' }}>
                  {summaries[c.key] ?? 'Open'}
                </span>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/profile"
              className="flex h-full min-h-[8.5rem] flex-col justify-center border border-dashed p-5 transition-colors duration-200 hover:bg-[var(--panel)]"
              style={{ borderColor: 'var(--line-strong)', borderRadius: 'var(--radius-card)' }}
            >
              <span
                className="inline-flex size-12 items-center justify-center rounded-2xl"
                style={{ background: 'var(--primary-light)', color: 'var(--primary)' }}
                aria-hidden
              >
                <Plus size={22} strokeWidth={2} />
              </span>
              <span className="mt-4 text-[15px] font-semibold">Add a category</span>
              <span className="mt-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
                Turn areas on or off in Profile.
              </span>
            </Link>
          </li>
        </ul>
      )}
    </>
  );
}
