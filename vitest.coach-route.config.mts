import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

/**
 * /api/coach's live end-to-end test: runs against a real Supabase project,
 * so - like tests/rls/ - it is kept out of the default `npm test` run
 * (vitest.config.mts excludes it) and given its own config here instead of
 * relying on a CLI filter, since the default config's own exclude would
 * otherwise swallow it even when named explicitly.
 */
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: ['tests/coach-route.test.ts'],
  },
});
