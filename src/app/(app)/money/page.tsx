import Link from 'next/link';
import { FileUp, TrendingUp } from 'lucide-react';
import { Panel, PageHeader, Ring, Section, Why } from '@/components/ui';
import { SampleBanner } from '@/components/sample-banner';
import { SpendEntry } from '@/components/spend-entry';
import { MonthlyLimit } from '@/components/monthly-limit';
import { FoodSpendPanel } from '@/components/food-spend-panel';
import { CommitmentsPanel } from '@/components/commitments-panel';
import { SalaryPanel } from '@/components/salary-panel';
import { SavingsPanel } from '@/components/savings-panel';
import { getMoneyMonth } from '@/lib/data/money';
import { getFoodSpend } from '@/lib/data/food-spend';
import { getCommitments } from '@/lib/data/commitments';
import { getSalaryView } from '@/lib/data/salary';
import { getSavingsGoals } from '@/lib/data/savings';
import { CATEGORIES, formatRupees, type CategoryTotal } from '@/lib/engines/money';
import { SpendList } from '@/components/spend-list';

/**
 * One category's share of the month.
 *
 * Not the shared `Rail`: that renders whatever number it is given with
 * `toLocaleString`, and these amounts are in paise. Handing it 1250000 printed
 * "12,50,000" next to a bar meaning twelve and a half thousand rupees, which
 * is off by a factor of a hundred and reads as a wrong total rather than a
 * formatting slip. Money needs a bar that knows it is money.
 */
function CategoryBar({ category, totalPaise }: { category: CategoryTotal; totalPaise: number }) {
  const pct = totalPaise > 0 ? (category.paise / totalPaise) * 100 : 0;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium">
          <span aria-hidden>{category.category.startsWith('topic:') ? '✎' : (EMOJI.get(category.category as never) ?? '•')}</span> {category.label}
        </span>
        <span className="data shrink-0 text-sm">
          <span style={{ fontWeight: 600 }}>{formatRupees(category.paise)}</span>
          <span style={{ color: 'var(--fg-subtle)' }}> · {Math.round(category.share * 100)}%</span>
        </span>
      </div>
      <div
        className="relative mt-1.5 w-full overflow-hidden"
        style={{ height: 8, background: 'var(--ground)', borderRadius: 8 }}
        role="img"
        aria-label={`${category.label}: ${formatRupees(category.paise)}, ${Math.round(category.share * 100)} percent of this month`}
      >
        <div
          className="absolute inset-y-0 left-0"
          style={{ width: `${pct}%`, background: 'var(--primary)', borderRadius: 8 }}
        />
      </div>
    </div>
  );
}

export const metadata = { title: 'Money — My Buddy' };

const EMOJI = new Map(CATEGORIES.map((c) => [c.id, c.emoji]));

/**
 * The money screen.
 *
 * Deliberately the same shape as the food screen: one big ring for the number
 * that decides everything, the entry form right under it, and the detail
 * below. Someone who has learned to read "calories left" already knows how to
 * read "money left" — reusing the pattern is worth more than a novel layout.
 *
 * Nothing here scolds. Going over is stated with the number and what to do
 * next, never as a failing.
 */
export default async function MoneyPage() {
  const view = await getMoneyMonth();
  const { summary, window } = view;

  /*
   * The food estimate covers the month *so far*, not the whole month.
   *
   * `window.end` is exclusive and sits in the future mid-month; using it would
   * pro-rate the food budget across days that have not happened and make every
   * month look under budget until the last day of it.
   */
  const todayIso = new Date().toISOString().slice(0, 10);
  const [foodSpend, commitments, salary, savings] = await Promise.all([
    getFoodSpend(window.start, todayIso),
    /*
     * `summary.totalPaise` already includes any commitment settled this month,
     * because paying one writes an ordinary spend. The engine subtracts only
     * what is still *outstanding*, so nothing is counted twice.
     */
    getCommitments(
      window.start,
      window.end,
      summary.limitPaise,
      summary.totalPaise,
      window.daysLeft,
    ),
    getSalaryView(window.start, window.end),
    getSavingsGoals(),
  ]);

  const spent = summary.totalPaise;
  const limit = summary.limitPaise;
  const over = summary.overBudget;

  return (
    <>
      <SampleBanner isSample={view.isSample} />

      <PageHeader
        title="Money"
        lede={`${window.label} — ${window.daysLeft} day${window.daysLeft === 1 ? '' : 's'} left in this month.`}
        action={
          <div className="flex flex-wrap gap-x-5">
            <Link
              href="/money/trends"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium"
              style={{ color: 'var(--primary-dark)' }}
            >
              <TrendingUp size={16} aria-hidden /> Trends over time
            </Link>
            <Link
              href="/money/import"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium"
              style={{ color: 'var(--primary-dark)' }}
            >
              <FileUp size={16} aria-hidden /> Import a statement
            </Link>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Panel feature className="sm:flex sm:items-center sm:gap-7">
            <div className="flex justify-center sm:shrink-0">
              <Ring
                label="Spent"
                value={spent}
                // With no limit the ring has nothing to fill against, so it is
                // drawn against what has been spent — a full circle that
                // states the total rather than implying a target.
                target={limit ?? Math.max(spent, 1)}
                unit="₹"
                size="lg"
                hideCaption
                centre={
                  <>
                    <span
                      className="data text-[30px] font-semibold leading-none"
                      style={{ color: over ? 'var(--signal)' : 'var(--fg)' }}
                    >
                      {formatRupees(
                        limit === null ? spent : Math.abs(summary.remainingPaise ?? 0),
                        { compact: true },
                      )}
                    </span>
                    <span className="mt-1 text-[13px]" style={{ color: 'var(--fg-muted)' }}>
                      {limit === null ? 'spent' : over ? 'over' : 'left'}
                    </span>
                  </>
                }
              />
            </div>

            <div className="mt-5 min-w-0 flex-1 sm:mt-0">
              <p className="text-[15px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {summary.message}
              </p>

              {/* Beside the spending, never inside it: kept money is not spent
                  money, and counting it against the plan made saving look like
                  overspending. See countsAsSpending. */}
              {summary.setAsidePaise > 0 && summary.totalPaise > 0 ? (
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: 'var(--fg-subtle)' }}>
                  <span className="data">{formatRupees(summary.setAsidePaise)}</span> set aside as
                  savings this month as well — kept, not spent, so it is not counted here.
                </p>
              ) : null}

              {limit !== null ? (
                <Why label="How this is worked out">
                  <p>
                    You have spent <span className="data">{formatRupees(spent)}</span> of{' '}
                    <span className="data">{formatRupees(limit)}</span> in the{' '}
                    <span className="data">{window.daysElapsed}</span> days since{' '}
                    {window.start.split('-').reverse().join('/')}.
                  </p>
                  <p className="mt-2">
                    That is about <span className="data">{formatRupees(summary.averagePerDayPaise)}</span>{' '}
                    a day so far. Carrying on at that rate would finish the month near{' '}
                    <span className="data">{formatRupees(summary.projectedPaise)}</span>.
                  </p>
                  <p className="mt-2">
                    Money filed as savings is not part of this. It is kept rather than spent, so
                    putting money towards a goal never makes the month look overspent.
                  </p>
                  <p className="mt-2">
                    Only what you have actually recorded is counted here. If something is missing,
                    the total is lower than your real spending — we would rather show you a number
                    you can check than guess at the rest.
                  </p>
                </Why>
              ) : null}
            </div>
          </Panel>

          {/* Directly under the headline figure, because it corrects it: what
              is left is not what is free until the rent is set aside. */}
          {commitments ? (
            <Panel>
              <CommitmentsPanel summary={commitments} canEdit={!view.isSample} />
            </Panel>
          ) : null}

          <Panel>
            <Section title="Add a spend">
              <SpendEntry canSave={!view.isSample} recentTopics={view.recentTopics} />
            </Section>
          </Panel>

          <Panel>
            <Section title="Your monthly amount">
              <MonthlyLimit
                canSave={!view.isSample}
                currentPaise={limit}
                monthStartDay={view.monthStartDay}
              />
            </Section>
          </Panel>
        </div>

        <div className="space-y-4 lg:space-y-5">
          {/* The question people actually ask on the 25th. It leads the column
              because it reframes everything below it as a share of what came in. */}
          {salary ? (
            <Panel>
              <SalaryPanel view={salary} canEdit={!view.isSample} />
            </Panel>
          ) : null}

          {/* Beside the salary breakdown, which already counts what went into
              these as set aside. */}
          {savings ? (
            <Panel>
              <SavingsPanel goals={savings} canEdit={!view.isSample} />
            </Panel>
          ) : null}

          <Panel>
            <Section
              title="Where it went"
              meta={summary.byCategory.length > 0 ? formatRupees(spent) : undefined}
            >
              {summary.byCategory.length > 0 ? (
                <div className="space-y-3">
                  {summary.byCategory.map((c) => (
                    <CategoryBar key={c.category} category={c} totalPaise={spent} />
                  ))}
                </div>
              ) : (
                <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
                  {summary.setAsidePaise > 0 ? 'No spending' : 'Nothing'} recorded yet this month.
                  Add the last thing you paid for and it will appear here.
                </p>
              )}

              {summary.setAsidePaise > 0 ? (
                <p className="mt-3 text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
                  <span aria-hidden>🏦</span> Set aside as savings:{' '}
                  <span className="data" style={{ color: 'var(--fg)', fontWeight: 600 }}>
                    {formatRupees(summary.setAsidePaise)}
                  </span>{' '}
                  — not included above.
                </p>
              ) : null}
            </Section>
          </Panel>

          {/* Beside the spending, never inside it — see FoodSpendPanel. */}
          {foodSpend ? (
            <Panel>
              <FoodSpendPanel view={foodSpend} />
            </Panel>
          ) : null}

          <Panel>
            <Section
              title="Recent"
              meta={view.recent.length > 0 ? `${view.recent.length} this month` : undefined}
            >
              <SpendList spends={view.recent.slice(0, 25)} canEdit={!view.isSample} />
            </Section>
          </Panel>
        </div>
      </div>
    </>
  );
}
