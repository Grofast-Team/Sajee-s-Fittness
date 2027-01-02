'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { AlarmClock, Check, Flame, Loader2, Plus, X } from 'lucide-react';
import { Alert, Button, EmptyState, Field, inputClass, inputStyle } from '@/components/ui';
import { addChecklistItem, deleteChecklistItem, setChecklistTick } from '@/lib/actions/checklist';
import type { ChecklistItem } from '@/lib/engines/checklist';
import { MicButton } from '@/components/mic-button';
import { appendDictation } from '@/lib/voice/dictate';

/** 'HH:MM' (24h) as '6:00 AM'. */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** One tickable row, shared by the Checklist page and the Dashboard. */
export function ChecklistRow({
  item,
  done,
  onToggle,
  onDelete,
  busy,
}: {
  item: ChecklistItem;
  done: boolean;
  onToggle: () => void;
  onDelete?: () => void;
  busy?: boolean;
}) {
  return (
    <li className="flex items-center gap-3 border-b py-2 last:border-0" style={{ borderColor: 'var(--line)' }}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={item.label}
        onClick={onToggle}
        className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-left"
      >
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-lg border-2 transition-colors duration-150"
          style={{
            borderColor: done ? 'var(--primary)' : 'var(--line-strong)',
            background: done ? 'var(--primary)' : 'var(--surface)',
            color: '#ffffff',
          }}
        >
          {done ? <Check size={16} strokeWidth={3} aria-hidden /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className="block text-[15px] font-medium"
            style={{
              color: done ? 'var(--fg-subtle)' : 'var(--fg)',
              textDecoration: done ? 'line-through' : undefined,
            }}
          >
            {item.label}
          </span>
          {item.remindAt ? (
            <span className="mt-0.5 flex items-center gap-1 text-[12px]" style={{ color: 'var(--fg-subtle)' }}>
              <AlarmClock size={12} aria-hidden /> {formatTime(item.remindAt)}
            </span>
          ) : null}
        </span>
      </button>
      {onDelete ? (
        <button
          type="button"
          aria-label={`Delete ${item.label}`}
          disabled={busy}
          onClick={onDelete}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px]"
          style={{ color: 'var(--fg-subtle)' }}
        >
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <X size={14} aria-hidden />}
        </button>
      ) : null}
    </li>
  );
}

/** Optimistic ticks: the box fills the moment it is tapped. */
export function useTicks(initial: string[]) {
  const [ticked, setTicked] = useOptimistic(new Set(initial), (set: Set<string>, change: { id: string; done: boolean }) => {
    const next = new Set(set);
    if (change.done) next.add(change.id);
    else next.delete(change.id);
    return next;
  });
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    const done = !ticked.has(id);
    setError(null);
    startTransition(async () => {
      setTicked({ id, done });
      const result = await setChecklistTick(id, done);
      if (!result.ok) setError(result.error);
    });
  }
  return { ticked, toggle, error };
}

export function ChecklistPanel({
  items,
  tickedToday,
  streak,
}: {
  items: ChecklistItem[];
  tickedToday: string[];
  streak: number;
}) {
  const { ticked, toggle, error } = useTicks(tickedToday);
  const [adding, setAdding] = useState(items.length === 0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  const done = items.filter((i) => ticked.has(i.id)).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  function remove(id: string) {
    setBusyId(id);
    setState(null);
    startTransition(async () => {
      const result = await deleteChecklistItem(id);
      startTransition(() => {
        setBusyId(null);
        if (!result.ok) setState({ ok: false, text: result.error });
      });
    });
  }

  return (
    <div>
      {items.length > 0 ? (
        <div className="mb-4">
          <div className="flex items-end justify-between">
            <p className="data display text-[30px]" style={{ color: 'var(--primary)' }}>
              {done}/{items.length}
              <span className="ml-2 text-[14px] font-medium" style={{ color: 'var(--fg-muted)' }}>
                {done === items.length ? 'All done today' : 'done today'}
              </span>
            </p>
            {streak > 0 ? (
              <span
                className="mb-1.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold"
                style={{ background: 'var(--primary)', color: '#ffffff' }}
              >
                <Flame size={14} aria-hidden /> {streak} day{streak === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: 'var(--ground)' }}>
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${pct}%`, background: 'var(--primary)' }}
            />
          </div>
        </div>
      ) : (
        <EmptyState title="Your daily checklist" detail="Add the things you want to do every day. Ticks clear each morning." />
      )}

      <ul>
        {items.map((item) => (
          <ChecklistRow
            key={item.id}
            item={item}
            done={ticked.has(item.id)}
            onToggle={() => toggle(item.id)}
            onDelete={() => remove(item.id)}
            busy={busyId === item.id}
          />
        ))}
      </ul>

      {error || state ? (
        <div className="mt-3">
          <Alert tone={state?.ok ? 'success' : 'error'}>{error ?? state?.text}</Alert>
        </div>
      ) : null}

      {adding ? (
        <AddForm onDone={(r) => { setState(r.ok ? null : r); if (r.ok) setAdding(false); }} />
      ) : (
        <Button className="mt-4" variant="ghost" fullWidth onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> Add an item
        </Button>
      )}
    </div>
  );
}

function AddForm({ onDone }: { onDone: (r: { ok: boolean; text: string }) => void }) {
  const [label, setLabel] = useState('');
  const [remind, setRemind] = useState(false);
  const [time, setTime] = useState('07:00');
  const [saving, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await addChecklistItem({ label, remindAt: remind ? time : null });
      startTransition(() => {
        onDone({ ok: result.ok, text: result.ok ? result.message : result.error });
        if (result.ok) setLabel('');
      });
    });
  }

  return (
    <div className="mt-4 space-y-3 border p-4" style={{ borderColor: 'var(--primary-border)', borderRadius: 'var(--radius-control)' }}>
      <Field label="Every day I will…" htmlFor="c-label">
        <div className="flex items-center gap-2">
          <input
            id="c-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={120}
            placeholder="Walk 30 minutes"
            className={inputClass}
            style={inputStyle}
          />
          <MicButton onText={(t) => setLabel((cur) => appendDictation(cur, t, 120))} />
        </div>
      </Field>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
        <input
          type="checkbox"
          checked={remind}
          onChange={(e) => setRemind(e.target.checked)}
          className="size-5 accent-[var(--primary)]"
        />
        Remind me if it&apos;s not done
      </label>

      {remind ? (
        <Field label="At what time?" htmlFor="c-time">
          <input
            id="c-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={`data ${inputClass}`}
            style={inputStyle}
          />
        </Field>
      ) : null}

      <Button fullWidth disabled={saving || !label.trim()} onClick={submit}>
        {saving ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden /> Saving…
          </>
        ) : (
          'Add it'
        )}
      </Button>
    </div>
  );
}

/** Dashboard card: checklist items past their reminder time and not ticked. */
export function ChecklistDue({ items }: { items: ChecklistItem[] }) {
  const { ticked, toggle, error } = useTicks([]);
  const left = items.filter((i) => !ticked.has(i.id));
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Checklist reminders"
      className="border p-4"
      style={{ borderColor: 'var(--primary)', borderRadius: 'var(--radius-card)', background: 'var(--surface)' }}
    >
      <p className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: 'var(--primary)' }}>
        <AlarmClock size={18} aria-hidden />
        {left.length === 0 ? 'All caught up. Nice!' : `Still to do (${left.length})`}
      </p>
      <ul className="mt-1">
        {items.map((item) => (
          <ChecklistRow key={item.id} item={item} done={ticked.has(item.id)} onToggle={() => toggle(item.id)} />
        ))}
      </ul>
      {error ? <Alert tone="error">{error}</Alert> : null}
    </section>
  );
}
