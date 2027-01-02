'use client';

import { useOptimistic, useTransition } from 'react';
import { X } from 'lucide-react';
import { deleteBuddyMemory } from '@/lib/actions/buddy';
import type { BuddyMemoryRow } from '@/lib/data/buddy';

/** Every fact Buddy keeps, each one forgettable in a tap. */
export function MemoryList({ memories }: { memories: BuddyMemoryRow[] }) {
  const [shown, remove] = useOptimistic(memories, (list, id: string) => list.filter((m) => m.id !== id));
  const [, start] = useTransition();

  if (shown.length === 0) {
    return (
      <p className="text-[15px]" style={{ color: 'var(--fg-muted)' }}>
        Nothing yet. Chat with Buddy and it will learn.
      </p>
    );
  }

  return (
    <ul>
      {shown.map((m) => (
        <li
          key={m.id}
          className="flex items-center gap-3 border-b py-3 last:border-0"
          style={{ borderColor: 'var(--line)' }}
        >
          <div className="min-w-0 flex-1">
            <p className="text-[15px]">{m.fact}</p>
            <p className="text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
              {m.source === 'interview' ? 'From the interview' : 'From chat'}
            </p>
          </div>
          <button
            type="button"
            aria-label={`Forget: ${m.fact}`}
            onClick={() =>
              start(async () => {
                remove(m.id);
                await deleteBuddyMemory(m.id);
              })
            }
            className="flex size-11 shrink-0 items-center justify-center rounded-full"
            style={{ color: 'var(--fg-subtle)' }}
          >
            <X size={18} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
