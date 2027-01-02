import { describe, expect, it } from 'vitest';
import { speakable } from '@/lib/voice/speak';

describe('speakable', () => {
  it('reads words, not markdown or emoji', () => {
    expect(speakable('**Seri!** Saved it 👍')).toBe('Seri! Saved it');
    expect(speakable('- one\n- two')).toBe('one two');
  });
  it('keeps a long reply short enough to listen to', () => {
    expect(speakable('word '.repeat(300)).length).toBeLessThanOrEqual(600);
  });
});
