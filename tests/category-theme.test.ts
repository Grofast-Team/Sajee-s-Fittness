import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '@/lib/engines/categories';
import { categoryIcon, FALLBACK_ICON } from '@/components/category-icon';

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

/** The text of the first block that opens with `selector {`. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `missing block ${selector}`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(start, i);
  }
  throw new Error(`unclosed block ${selector}`);
}

const topLevel = CATEGORIES.filter((c) => !c.parentKey);

describe('category colours and icons', () => {
  const blocks = {
    light: block(':root'),
    'dark (system)': block(":root:not([data-theme='light'])"),
    'dark (chosen)': block(":root[data-theme='dark']"),
  };

  for (const [name, text] of Object.entries(blocks)) {
    it(`defines a colour and a soft tint for every category in ${name}`, () => {
      for (const c of topLevel) {
        expect(text, `--cat-${c.key}`).toMatch(new RegExp(`--cat-${c.key}:`));
        expect(text, `--cat-${c.key}-soft`).toMatch(new RegExp(`--cat-${c.key}-soft:`));
      }
    });
  }

  it('gives every category, Coach included, a real icon rather than the fallback', () => {
    for (const c of CATEGORIES) {
      expect(categoryIcon(c.icon), c.key).not.toBe(FALLBACK_ICON);
    }
  });
});
