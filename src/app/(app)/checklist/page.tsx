import { Panel, PageHeader } from '@/components/ui';
import { ChecklistPanel } from '@/components/checklist-panel';
import { getChecklist } from '@/lib/data/checklist';
import { streak, tickedOn } from '@/lib/engines/checklist';

export const metadata = { title: 'Checklist — My Buddy' };

/**
 * The daily checklist. Not route-guarded, like /reminders: only adding is
 * gated on the category, so a direct visit with it off shows a harmless list.
 */
export default async function ChecklistPage() {
  const view = await getChecklist();
  const today = tickedOn(view.ticks, view.today);

  return (
    <>
      <PageHeader title="Checklist" lede="Same list every day. Ticks clear each morning." />
      <Panel>
        <ChecklistPanel
          items={view.items}
          tickedToday={[...today]}
          streak={streak(view.items, view.ticks, view.today)}
        />
      </Panel>
    </>
  );
}
