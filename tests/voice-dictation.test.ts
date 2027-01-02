import { describe, expect, it } from 'vitest';
import { appendDictation } from '@/lib/voice/dictate';

describe('appendDictation', () => {
  it('fills an empty box', () => {
    expect(appendDictation('', '  2 dosa saaptaen ')).toBe('2 dosa saaptaen');
  });
  it('adds after existing text with one space', () => {
    expect(appendDictation('Walk  ', '30 minutes')).toBe('Walk 30 minutes');
  });
  it('ignores silence', () => {
    expect(appendDictation('Walk', '   ')).toBe('Walk');
  });
  it('squeezes repeated spaces from speech', () => {
    expect(appendDictation('', 'petrol   ku 300')).toBe('petrol ku 300');
  });
  it('respects the box limit', () => {
    expect(appendDictation('abc', 'defgh', 6)).toBe('abc de');
  });
});
