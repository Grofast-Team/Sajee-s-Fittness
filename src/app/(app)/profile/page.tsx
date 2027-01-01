import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { ProfileToggle } from '@/components/profile-toggle';
import { CategoryBadge } from '@/components/category-icon';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { getEnabledCategories } from '@/lib/data/categories';
import { CATEGORIES } from '@/lib/engines/categories';

export const metadata = { title: 'Profile — FitCoach' };

/** One plain line under each category's name: what it covers, not a pitch. */
const DESCRIPTIONS: Record<string, string> = {
  money: 'Spending, salary and savings',
  fitness: 'Food, workouts, steps and weight',
  reminders: 'Reminders you set for yourself',
  checklist: 'Not available yet',
  cycle: 'Periods, symptoms and the next likely date',
};

/**
 * Where every category is turned on or off.
 *
 * Sub-features (Coach) do not appear here - they have no independent
 * toggle, per design spec section 11; their visibility is computed from
 * their parent everywhere else in the app.
 *
 * Checklist is listed - the registry says it exists - but shown as not
 * available rather than with a working switch, since its page does not
 * exist until its own sub-phase (4c). Reminders (4b) and Cycle (4d) have
 * pages, so they get real switches. A switch with nowhere to go would be
 * worse than not listing a category at all.
 */
export default async function ProfilePage() {
  let enabled = new Set<string>();
  if (supabaseConfigured) {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) enabled = new Set(await getEnabledCategories(supabase, auth.user.id));
  }

  const topLevel = CATEGORIES.filter((c) => !c.parentKey);

  return (
    <>
      <PageHeader title="Profile" />

      <section aria-labelledby="categories-heading">
        <h2 id="categories-heading" className="display text-[22px]">
          Your categories
        </h2>
        <p className="mt-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
          Turn on the areas you want to track. Turning one off hides it and keeps its data.
        </p>

        <ul
          className="mt-5 divide-y overflow-hidden border"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--line)',
            borderRadius: 'var(--radius-card)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {topLevel.map((c) => {
            const isEnabled = enabled.has(c.key);
            const hasPage = c.key === 'money' || c.key === 'reminders' || c.key === 'cycle';
            const available = c.requiresSetup || hasPage;

            let control;
            if (c.requiresSetup) {
              // Fitness: no switch. Enabling it means computing a real
              // plan, which this screen does not do - it links to the
              // interview instead, exactly as toggleCategory's own
              // refusal to enable Fitness expects.
              control = isEnabled ? (
                <span className="text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
                  On
                </span>
              ) : (
                <Link
                  href="/onboarding"
                  className="inline-flex min-h-11 items-center text-[13px] font-semibold"
                  style={{ color: 'var(--primary-dark)' }}
                >
                  Set up →
                </Link>
              );
            } else if (hasPage) {
              control = (
                <ProfileToggle categoryKey={c.key} label={c.label} initialEnabled={isEnabled} />
              );
            } else {
              control = null;
            }

            return (
              <li
                key={c.key}
                className="flex items-center gap-4 px-4 py-4 sm:px-5"
                style={{ borderColor: 'var(--line)' }}
              >
                <span style={{ opacity: available ? 1 : 0.45 }}>
                  <CategoryBadge categoryKey={c.key} icon={c.icon} size="sm" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block text-[15px] font-semibold"
                    style={{ color: available ? 'var(--fg)' : 'var(--fg-muted)' }}
                  >
                    {c.label}
                  </span>
                  <span className="block text-[13px]" style={{ color: 'var(--fg-muted)' }}>
                    {DESCRIPTIONS[c.key]}
                  </span>
                </span>
                {control}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
