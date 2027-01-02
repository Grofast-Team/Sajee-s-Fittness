'use client';

import { useState, useTransition } from 'react';
import { Loader2, PenLine, Utensils } from 'lucide-react';
import { formatRupees } from '@/lib/engines/money';
import { undoBuddySave } from '@/lib/actions/buddy';

export type SavedOutput =
  | { kind: 'spend'; ok: true; spendId: string; label: string; amountPaise: number; undone?: boolean }
  | { kind: 'meal'; ok: true; logId: string; description: string; kcal: number; undone?: boolean };

/** What Buddy saved, right under its reply, with Undo. */
export function SavedCard({
  messageId,
  toolCallId,
  output,
}: {
  messageId: string;
  toolCallId: string;
  output: SavedOutput;
}) {
  const [undone, setUndone] = useState(output.undone === true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const label = output.kind === 'spend' ? output.label : output.description;
  const figure = output.kind === 'spend' ? formatRupees(output.amountPaise) : `~${output.kcal} kcal`;

  function undo() {
    setError(null);
    start(async () => {
      const r = await undoBuddySave({ messageId, toolCallId });
      if (r.ok) setUndone(true);
      else setError(r.error);
    });
  }

  return (
    <>
      <div
        className="mt-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm"
        style={{ background: 'var(--primary-light)', opacity: undone ? 0.6 : 1 }}
      >
        {output.kind === 'spend' ? <PenLine size={15} aria-hidden /> : <Utensils size={15} aria-hidden />}
        <span className={`min-w-0 truncate font-medium ${undone ? 'line-through' : ''}`}>{label}</span>
        <span className="data ml-auto shrink-0 font-semibold">{figure}</span>
        {undone ? (
          <span className="shrink-0 text-[13px]" style={{ color: 'var(--fg-muted)' }}>
            Removed
          </span>
        ) : (
          <button
            type="button"
            onClick={undo}
            disabled={pending}
            aria-label={`Undo ${label}`}
            className="min-h-9 shrink-0 rounded-full border px-3 text-[13px] font-semibold"
            style={{ background: '#fff', borderColor: 'var(--primary-border)', color: 'var(--primary)' }}
          >
            {pending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : 'Undo'}
          </button>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[13px]" style={{ color: 'var(--danger, #b42318)' }}>
          {error}
        </p>
      ) : null}
    </>
  );
}
