'use client';

import { useState, useTransition } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { Alert, Button, EmptyState, Field, inputClass, inputStyle } from '@/components/ui';
import { createReminder, deleteReminder, setReminderActive } from '@/lib/actions/reminders';
import type { ReminderRuleView } from '@/lib/data/reminders';

/**
 * A user's own daily reminders: list, pause/resume, delete, and a simple
 * add form. Reuses CommitmentsPanel's list/add-form shape rather than
 * inventing a new one.
 */
export function RemindersPanel({ rules }: { rules: ReminderRuleView[] }) {
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function run(id: string, fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) {
    setBusyId(id);
    setState(null);
    startTransition(async () => {
      const result = await fn();
      startTransition(() => {
        setState({ ok: result.ok, text: result.ok ? (result.message ?? '') : (result.error ?? '') });
        setBusyId(null);
      });
    });
  }

  return (
    <div>
      {rules.length === 0 ? (
        <EmptyState
          title="No reminders yet"
          detail="Add one below - a label and a time - and it will show up here every day."
        />
      ) : (
        <ul>
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="flex items-center justify-between gap-3 border-b py-2.5 first:pt-0 last:border-0 last:pb-0"
              style={{ borderColor: 'var(--line)' }}
            >
              <div className="min-w-0">
                <span
                  className="text-sm font-medium"
                  style={{ color: rule.active ? 'var(--fg)' : 'var(--fg-subtle)' }}
                >
                  {rule.label}
                </span>
                <span className="ml-2 text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
                  {rule.remindAt}
                  {rule.active ? '' : ' · paused'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId !== null}
                  onClick={() => run(rule.id, () => setReminderActive(rule.id, !rule.active))}
                >
                  {busyId === rule.id ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden />
                  ) : rule.active ? (
                    'Pause'
                  ) : (
                    'Resume'
                  )}
                </Button>

                <button
                  type="button"
                  aria-label={`Delete ${rule.label}`}
                  disabled={busyId !== null}
                  onClick={() => run(rule.id, () => deleteReminder(rule.id))}
                  className="flex size-9 cursor-pointer items-center justify-center rounded-[10px]"
                  style={{ color: 'var(--fg-subtle)' }}
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {state ? (
        <div className="mt-3">
          <Alert tone={state.ok ? 'success' : 'error'}>{state.text}</Alert>
        </div>
      ) : null}

      {adding ? (
        <AddForm
          onDone={(result) => {
            setState(result);
            if (result.ok) setAdding(false);
          }}
        />
      ) : (
        <Button className="mt-4" variant="ghost" fullWidth onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> Add a reminder
        </Button>
      )}
    </div>
  );
}

function AddForm({ onDone }: { onDone: (r: { ok: boolean; text: string }) => void }) {
  const [label, setLabel] = useState('');
  const [time, setTime] = useState('08:00');
  const [saving, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await createReminder({ label, remindAt: time });
      startTransition(() => {
        onDone({ ok: result.ok, text: result.ok ? result.message : result.error });
        if (result.ok) setLabel('');
      });
    });
  }

  return (
    <div
      className="mt-4 space-y-3 p-3.5"
      style={{ background: 'var(--bg)', borderRadius: 'var(--radius-control)' }}
    >
      <Field label="Remind me to…" htmlFor="r-label">
        <input
          id="r-label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={120}
          placeholder="Take the evening tablets"
          className={inputClass}
          style={inputStyle}
        />
      </Field>

      <Field label="At what time?" htmlFor="r-time">
        <input
          id="r-time"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className={`data ${inputClass}`}
          style={inputStyle}
        />
      </Field>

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
