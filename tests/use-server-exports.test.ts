import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A 'use server' file may export only async functions. Anything else - a
 * zod schema, a constant - passes tsc, eslint, the unit tests and
 * `next build`, then throws "A 'use server' file can only export async
 * functions" the first time the action is called on a real server. That is
 * exactly how onboarding-name.ts stranded every new user on the name step:
 * sample mode skipped the step, so nothing ran the action until the site was
 * connected to a database.
 *
 * Type-only exports are erased at compile time and are fine.
 */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const useServerFiles = sourceFiles('src').filter((file) =>
  /^\s*(\/\/[^\n]*\n\s*)*['"]use server['"]/.test(readFileSync(file, 'utf-8')),
);

describe("'use server' files", () => {
  it('finds the action files it is meant to check', () => {
    expect(useServerFiles.length).toBeGreaterThan(5);
  });

  for (const file of useServerFiles) {
    it(`${file} exports only async functions`, () => {
      const offending = readFileSync(file, 'utf-8')
        .split('\n')
        .filter((line) => /^export\s/.test(line))
        .filter((line) => !/^export\s+(async\s+function|type\s|interface\s)/.test(line));
      expect(offending).toEqual([]);
    });
  }
});
