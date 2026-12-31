'use client';

import { useMemo, useState, useTransition } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { clearCycleDay, saveCycleDay } from '@/lib/actions/cycle';
import {
  FLOWS,
  SYMPTOMS,
  SYMPTOM_LABELS,
  isEmptyDay,
  type CycleDay,
  type Flow,
  type Prediction,
  type Symptom,
} from '@/lib/engines/cycle';

/**
 * Month calendar plus the editor for one day.
 *
 * Each tap in the editor saves straight away; the server action revalidates
 * the page, and local state shows the change immediately. Future days can't
 * be selected. There is deliberately no ovulation or fertile-day marker.
 */

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const FLOW_LABELS: Record<Flow | 'none', string> = {
  none: 'None',
  spotting: 'Spotting',
  light: 'Light',
  medium: 'Medium',
  heavy: 'Heavy',
};
/** Dot size by flow, so intensity reads without a legend. */
const DOT: Record<Flow, number> = { spotting: 5, light: 8, medium: 11, heavy: 14 };

function iso(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}

function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= count; d++) cells.push(iso(y, m - 1, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return iso(y, m - 1 + n, 1).slice(0, 7);
}

function Pill({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className="min-h-11 px-4 text-sm font-medium transition-colors disabled:opacity-50"
      style={{
        borderRadius: '999px',
        background: active ? 'var(--primary)' : 'var(--surface)',
        color: active ? 'var(--on-primary)' : 'var(--fg)',
        boxShadow: active ? undefined : 'inset 0 0 0 1px var(--line-strong)',
      }}
    >
      {children}
    </button>
  );
}

export function CycleCalendar({
  days,
  prediction,
  todayDate,
  canSave,
  enabled,
}: {
  days: CycleDay[];
  prediction: Prediction | null;
  todayDate: string;
  canSave: boolean;
  /** Cycle switched on. Off: logging is disabled but a day can still be cleared. */
  enabled: boolean;
}) {
  const canLog = canSave && enabled;
  const [entries, setEntries] = useState(() => new Map(days.map((d) => [d.day, d])));
  // When the server sends fresh days (after an action revalidates the page),
  // take them - adjusting state during render, as React recommends over an effect.
  const [seenDays, setSeenDays] = useState(days);
  if (seenDays !== days) {
    setSeenDays(days);
    setEntries(new Map(days.map((d) => [d.day, d])));
  }

  const [month, setMonth] = useState(todayDate.slice(0, 7));
  const [selected, setSelected] = useState(todayDate);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const cells = useMemo(() => monthGrid(month), [month]);
  const current = entries.get(selected) ?? { day: selected, flow: null, symptoms: [] };
  const atCurrentMonth = month >= todayDate.slice(0, 7);

  function save(next: CycleDay) {
    const before = entries.get(next.day);
    setError(null);
    setEntries((m) => {
      const copy = new Map(m);
      if (isEmptyDay(next)) copy.delete(next.day);
      else copy.set(next.day, next);
      return copy;
    });
    startTransition(async () => {
      // An emptied day goes through the ungated clear, so it works with Cycle off.
      const result = isEmptyDay(next)
        ? await clearCycleDay(next.day)
        : await saveCycleDay({ day: next.day, flow: next.flow, symptoms: next.symptoms });
      if (!result.ok) {
        setError(result.error);
        setEntries((m) => {
          const copy = new Map(m);
          if (before) copy.set(next.day, before);
          else copy.delete(next.day);
          return copy;
        });
      }
    });
  }

  function toggleSymptom(s: Symptom) {
    const has = current.symptoms.includes(s);
    save({ ...current, symptoms: has ? current.symptoms.filter((x) => x !== s) : [...current.symptoms, s] });
  }

  const inPrediction = (day: string) => prediction !== null && day >= prediction.from && day <= prediction.to;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full"
          style={{ color: 'var(--fg-muted)' }}
        >
          <ChevronLeft size={20} aria-hidden />
        </button>
        <h3 className="display text-[18px]">{format(parseISO(`${month}-01`), 'MMMM yyyy')}</h3>
        <button
          type="button"
          aria-label="Next month"
          disabled={atCurrentMonth}
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-30"
          style={{ color: 'var(--fg-muted)' }}
        >
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label="Period calendar">
        {WEEKDAYS.map((w, i) => (
          <div key={i} className="pb-1 text-[12px] font-medium" style={{ color: 'var(--fg-subtle)' }}>
            {w}
          </div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`blank-${i}`} />;
          const entry = entries.get(day);
          const future = day > todayDate;
          const isSelected = day === selected;
          const band = inPrediction(day);
          const label = [
            format(parseISO(day), 'd MMMM'),
            entry?.flow ? `${FLOW_LABELS[entry.flow]} flow` : null,
            entry?.symptoms.length ? entry.symptoms.map((s) => SYMPTOM_LABELS[s]).join(', ') : null,
            band ? 'in the predicted range' : null,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <button
              key={day}
              type="button"
              role="gridcell"
              aria-selected={isSelected}
              aria-label={label}
              disabled={future}
              onClick={() => setSelected(day)}
              className="relative flex h-12 flex-col items-center justify-center rounded-xl text-sm disabled:cursor-default"
              style={{
                background: band ? 'var(--cycle-band)' : undefined,
                boxShadow: isSelected ? 'inset 0 0 0 2px var(--primary)' : undefined,
                color: future ? 'var(--fg-subtle)' : 'var(--fg)',
                fontWeight: day === todayDate ? 700 : 400,
              }}
            >
              <span>{Number(day.slice(8))}</span>
              <span className="flex h-3.5 items-center" aria-hidden>
                {entry?.flow ? (
                  <span
                    className="rounded-full"
                    style={{ width: DOT[entry.flow], height: DOT[entry.flow], background: 'var(--cycle)' }}
                  />
                ) : entry?.symptoms.length ? (
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--fg-subtle)' }} />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {prediction ? (
        <p className="mt-2 flex items-center gap-2 text-[13px]" style={{ color: 'var(--fg-muted)' }}>
          <span className="inline-block h-3 w-5 rounded" style={{ background: 'var(--cycle-band)' }} aria-hidden />
          Shaded days are the predicted range.
        </p>
      ) : null}

      <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--line)' }}>
        <h3 className="text-[15px] font-semibold">
          {selected === todayDate ? 'Today' : format(parseISO(selected), 'EEEE d MMMM')}
        </h3>

        <p className="mt-3 text-[13px] font-medium" style={{ color: 'var(--fg-muted)' }}>
          Flow
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['none', ...FLOWS] as const).map((f) => (
            <Pill
              key={f}
              active={(current.flow ?? 'none') === f}
              disabled={!canLog || pending}
              onClick={() => save({ ...current, flow: f === 'none' ? null : f })}
            >
              {FLOW_LABELS[f]}
            </Pill>
          ))}
        </div>

        <p className="mt-4 text-[13px] font-medium" style={{ color: 'var(--fg-muted)' }}>
          Symptoms
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SYMPTOMS.map((s) => (
            <Pill
              key={s}
              active={current.symptoms.includes(s)}
              disabled={!canLog || pending}
              onClick={() => toggleSymptom(s)}
            >
              {SYMPTOM_LABELS[s]}
            </Pill>
          ))}
        </div>

        {!canSave ? (
          <p className="mt-4 text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
            Sign in to log your own days.
          </p>
        ) : !enabled ? (
          <div className="mt-4">
            <p className="text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
              Cycle is switched off, so new days can&apos;t be logged. Turn it on in Profile. Your
              past days are kept.
            </p>
            {entries.has(selected) ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => save({ day: selected, flow: null, symptoms: [] })}
                className="mt-3 min-h-11 px-4 text-sm font-medium"
                style={{ borderRadius: '999px', boxShadow: 'inset 0 0 0 1px var(--line-strong)' }}
              >
                Clear this day
              </button>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="mt-4 text-[13px]" style={{ color: 'var(--alarm)' }}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
