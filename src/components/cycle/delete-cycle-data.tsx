'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui';
import { deleteAllCycleData, saveCycleDay } from '@/lib/actions/cycle';
import { periodStartEntry, type CycleDay } from '@/lib/engines/cycle';

/** Two-step "Delete all period data". Works even with Cycle switched off. */
export function DeleteCycleData({ canSave }: { canSave: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await deleteAllCycleData();
      setMessage({ ok: result.ok, text: result.ok ? result.message : result.error });
      setConfirming(false);
    });
  }

  return (
    <div>
      {confirming ? (
        <div>
          <p className="text-sm" style={{ color: 'var(--fg)' }}>
            This removes every day you&apos;ve logged. It can&apos;t be undone.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" disabled={pending} onClick={run}>
              Yes, delete everything
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
              Keep my data
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" disabled={!canSave} onClick={() => setConfirming(true)}>
          Delete all period data
        </Button>
      )}
      {message ? (
        <p
          role={message.ok ? 'status' : 'alert'}
          className="mt-3 text-[13px]"
          style={{ color: message.ok ? 'var(--fg-muted)' : 'var(--alarm)' }}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

/** "Period started today": marks today as a flow day without erasing
 *  symptoms or a heavier flow already logged for it. */
export function PeriodStartedToday({
  todayDate,
  todayEntry,
  canSave,
}: {
  todayDate: string;
  todayEntry: CycleDay | undefined;
  canSave: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <button
        type="button"
        disabled={!canSave || pending}
        onClick={() =>
          startTransition(async () => {
            const result = await saveCycleDay(periodStartEntry(todayEntry, todayDate));
            setError(result.ok ? null : result.error);
          })
        }
        className="mt-5 inline-flex min-h-11 items-center px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-85"
        style={{ borderRadius: '999px', background: 'var(--on-dark)', color: 'var(--primary-dark)' }}
      >
        Period started today
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-[13px]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
