import { Panel, PageHeader, Section } from '@/components/ui';
import { RemindersPanel } from '@/components/reminders-panel';
import { getReminderRules } from '@/lib/data/reminders';

export const metadata = { title: 'Reminders — My Buddy' };

/**
 * Not route-guarded by category the way Fitness is - matching /money, the
 * other no-setup category. Only the write-path actions are gated; direct
 * navigation here while the category is off shows an empty, harmless list.
 */
export default async function RemindersPage() {
  const rules = await getReminderRules();

  return (
    <>
      <PageHeader title="Reminders" lede="Daily nudges, at whatever time suits you." />

      <Panel>
        <Section title="Your reminders">
          <RemindersPanel rules={rules} />
        </Section>
      </Panel>
    </>
  );
}
