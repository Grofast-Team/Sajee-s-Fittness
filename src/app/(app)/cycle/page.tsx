import { Panel, PageHeader, Section } from '@/components/ui';
import { SampleBanner } from '@/components/sample-banner';
import { CycleCalendar } from '@/components/cycle/cycle-calendar';
import { CycleHistory } from '@/components/cycle/cycle-history';
import { DeleteCycleData, PeriodStartedToday } from '@/components/cycle/delete-cycle-data';
import { getCycleData } from '@/lib/data/cycle';
import { formatRange } from '@/lib/engines/cycle-summary';
import type { Prediction } from '@/lib/engines/cycle';

export const metadata = { title: 'Cycle — My Buddy' };

function tierLine(p: Prediction): string | null {
  if (p.tier === 'typical') return 'Rough: based on typical cycles, not yet yours.';
  if (p.tier === 'rough') return `Rough: based on ${p.basedOn} cycle${p.basedOn === 1 ? '' : 's'}.`;
  return null;
}

/**
 * The period tracker (spec docs/superpowers/specs/2026-12-31-cycle-tracker-design.md §4).
 *
 * Not route-guarded by category, matching /money and /reminders: only the
 * save action is gated, so with Cycle off this page still shows past data
 * and still lets someone delete it.
 */
export default async function CyclePage() {
  const cycle = await getCycleData();
  const canSave = !cycle.isSample;
  const todayEntry = cycle.days.find((d) => d.day === cycle.todayDate);
  const p = cycle.prediction;

  return (
    <>
      <SampleBanner isSample={cycle.isSample} />
      <PageHeader title="Cycle" />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Panel tone="accent" feature>
            {cycle.dayOfCycle !== null ? (
              <>
                <p className="display text-[34px] leading-tight">Day {cycle.dayOfCycle} of your cycle</p>
                {p ? (
                  <p className="mt-2 text-[17px]">
                    {cycle.late ? 'Your period is later than this range: ' : 'Next period likely '}
                    <span className="font-semibold">{formatRange(p)}</span>
                  </p>
                ) : null}
                {p && tierLine(p) ? (
                  <p className="mt-1 text-[13px]" style={{ opacity: 0.8 }}>
                    {tierLine(p)}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-[17px]">Log your last period to see when the next one is likely.</p>
            )}
            <PeriodStartedToday
              todayDate={cycle.todayDate}
              todayEntry={todayEntry}
              canSave={canSave && cycle.enabled}
            />
          </Panel>

          <Panel>
            <CycleCalendar
              days={cycle.days}
              prediction={p}
              todayDate={cycle.todayDate}
              canSave={canSave}
              enabled={cycle.enabled}
            />
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel>
            <Section title="Your cycles">
              <CycleHistory cycles={cycle.cycles} />
            </Section>
          </Panel>

          <Panel>
            <Section title="Privacy">
              <p className="mb-4 text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                Only you can see this, and it is never sent to the AI coach. Turning Cycle off in
                Profile keeps your data; this button deletes it.
              </p>
              <DeleteCycleData canSave={canSave} />
            </Section>
          </Panel>
        </div>
      </div>
    </>
  );
}
