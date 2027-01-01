import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Period data never reaches the AI coach (cycle tracker design spec,
 * non-goals). A source-level guard: if any file that builds the coach's
 * context or calls the model starts importing cycle data, this fails.
 */

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

const COACH_FILES = [
  ...tsFiles('src/lib/ai'),
  ...tsFiles('src/lib/coach'),
  ...tsFiles('src/app/api/coach'),
  'src/lib/data/coach.ts',
];

describe('the AI coach never sees period data', () => {
  for (const file of COACH_FILES) {
    it(`${file} does not read cycle data`, () => {
      const source = readFileSync(file, 'utf-8');
      expect(source).not.toContain('@/lib/data/cycle');
      expect(source).not.toContain('@/lib/engines/cycle');
      expect(source).not.toContain('cycle_days');
    });
  }
});
