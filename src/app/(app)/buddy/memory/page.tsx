import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageHeader, Panel } from '@/components/ui';
import { MemoryList } from '@/components/buddy/memory-list';
import { getBuddyMemories } from '@/lib/data/buddy';

export const metadata = { title: 'What Buddy knows — My Buddy' };

export default async function BuddyMemoryPage() {
  const memories = await getBuddyMemories();

  return (
    <>
      <Link
        href="/buddy"
        className="mt-4 inline-flex min-h-11 items-center gap-2 text-[15px] font-medium"
        style={{ color: 'var(--primary)' }}
      >
        <ArrowLeft size={18} aria-hidden /> Buddy
      </Link>
      <PageHeader title="What Buddy knows about me" lede="Tap ✕ to make Buddy forget something." className="pt-2 md:pt-4" />
      <Panel>
        <MemoryList memories={memories} />
      </Panel>
    </>
  );
}
