import type { LanguageModel } from 'ai';
import { MODELS } from '@/lib/config';

/**
 * The model Buddy talks with. In development and tests, BUDDY_MOCK=1 swaps in a
 * scripted pretend model so the whole chat can be exercised without a key or
 * spending money. Production always uses the real model.
 */
export async function buddyModel(): Promise<LanguageModel> {
  if (process.env.BUDDY_MOCK === '1' && process.env.NODE_ENV !== 'production') {
    const { scriptedBuddyModel } = await import('@/lib/buddy/mock-model');
    return scriptedBuddyModel();
  }
  return MODELS.buddy;
}
