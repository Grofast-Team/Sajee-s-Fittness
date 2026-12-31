import { format, parseISO } from 'date-fns';
import type { CycleLength } from '@/lib/engines/cycle';

/**
 * The last six cycles as bars, longest = full width. Cycles the prediction
 * leaves out (under 15 or over 60 days) are shown muted and say why, rather
 * than being hidden.
 */
export function CycleHistory({ cycles }: { cycles: CycleLength[] }) {
  if (cycles.length === 0) {
    return (
      <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
        Your cycle lengths will show here once you have logged two periods.
      </p>
    );
  }

  const recent = cycles.slice(-6);
  const longest = Math.max(...recent.map((c) => c.days));
  const counted = recent.filter((c) => c.counted);
  const average = counted.length
    ? Math.round(counted.reduce((a, c) => a + c.days, 0) / counted.length)
    : null;

  return (
    <div>
      <ul className="space-y-3">
        {recent.map((c) => (
          <li key={c.start}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span style={{ color: 'var(--fg-muted)' }}>From {format(parseISO(c.start), 'd MMM')}</span>
              <span className="data font-semibold" style={{ color: c.counted ? 'var(--fg)' : 'var(--fg-subtle)' }}>
                {c.days} days
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full" style={{ background: 'var(--primary-light)' }}>
              <div
                className="h-2 rounded-full"
                style={{
                  width: `${(c.days / longest) * 100}%`,
                  background: c.counted ? 'var(--primary)' : 'var(--line-strong)',
                }}
              />
            </div>
            {!c.counted ? (
              <p className="mt-1 text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
                Not counted, may be a missed log.
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {average !== null ? (
        <p className="mt-4 text-sm" style={{ color: 'var(--fg-muted)' }}>
          Average <span className="data font-semibold" style={{ color: 'var(--fg)' }}>{average} days</span>
          {counted.length < recent.length ? ' (counted cycles only)' : ''}
        </p>
      ) : null}
    </div>
  );
}
