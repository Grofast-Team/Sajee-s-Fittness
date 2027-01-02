import { describe, expect, it } from 'vitest';
import { buddyAiReady } from '@/lib/buddy/model';

describe('buddyAiReady', () => {
  it('is ready with a real AI setup anywhere', () => {
    expect(buddyAiReady({ aiConfigured: true, mock: false, nodeEnv: 'production' })).toBe(true);
  });
  it('lets the pretend model stand in only on a development server', () => {
    expect(buddyAiReady({ aiConfigured: false, mock: true, nodeEnv: 'development' })).toBe(true);
    expect(buddyAiReady({ aiConfigured: false, mock: true, nodeEnv: 'production' })).toBe(false);
    expect(buddyAiReady({ aiConfigured: false, mock: true, nodeEnv: 'test' })).toBe(false);
  });
  it('is not ready with nothing set up', () => {
    expect(buddyAiReady({ aiConfigured: false, mock: false, nodeEnv: 'development' })).toBe(false);
  });
});
