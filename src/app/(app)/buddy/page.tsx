import { PageHeader, Panel } from '@/components/ui';
import { BuddyChat } from '@/components/buddy/buddy-chat';
import { getBuddyPage } from '@/lib/data/buddy';

export const metadata = { title: 'Buddy — My Buddy' };

/** Buddy, the friend chat. Always on: not a switchable category. */
export default async function BuddyPage() {
  const view = await getBuddyPage();

  return (
    <>
      <PageHeader title="Buddy" />
      {view.aiReady ? (
        <BuddyChat
          initialMessages={view.messages}
          readAloud={view.readAloud}
          interviewStatus={view.interviewStatus}
        />
      ) : (
        <Panel>
          <p className="text-[15px]">Buddy needs the AI key set up before it can chat.</p>
        </Panel>
      )}
    </>
  );
}
