import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, splitForBottomNav } from '@/lib/engines/categories';

describe('splitForBottomNav', () => {
  it('keeps two categories in the bar, beside Home and Buddy, and moves the rest to More', () => {
    const top = CATEGORIES.filter((c) => !c.parentKey);
    const { primary, overflow } = splitForBottomNav(top);
    expect(primary.map((c) => c.key)).toEqual(top.slice(0, 2).map((c) => c.key));
    expect(overflow.map((c) => c.key)).toEqual(top.slice(2).map((c) => c.key));
  });

  // The More page is a server component. A function exported from a
  // 'use client' module cannot be called there: the build fails as soon as
  // the page is prerendered (any deploy without Supabase keys).
  it('is not imported by the More page from the client-only nav module', () => {
    const page = readFileSync(join(process.cwd(), 'src/app/(app)/more/page.tsx'), 'utf8');
    expect(page).not.toMatch(/from '@\/components\/app-nav'/);
  });
});
