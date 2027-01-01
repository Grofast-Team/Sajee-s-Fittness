import { format, parseISO } from 'date-fns';
import type { CycleView, Prediction } from '@/lib/engines/cycle';

/**
 * The Cycle tile's one line on the Dashboard (spec §5). Pure: the view
 * already carries today's day of cycle and the range.
 */

/** "14–20 Jan", or "22 Dec – 5 Jan" across a month boundary. */
export function formatRange(p: Prediction): string {
  const from = parseISO(p.from);
  const to = parseISO(p.to);
  return p.from.slice(0, 7) === p.to.slice(0, 7)
    ? `${format(from, 'd')}–${format(to, 'd MMM')}`
    : `${format(from, 'd MMM')} – ${format(to, 'd MMM')}`;
}

export function cycleSummary(view: CycleView): string {
  if (view.dayOfCycle === null) return 'Log your last period to start';
  const day = `Day ${view.dayOfCycle} of your cycle`;
  if (!view.prediction) return day;
  if (view.late) return `${day} · later than expected`;
  return `${day} · next period around ${formatRange(view.prediction)}`;
}
