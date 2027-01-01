import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    // Tests that import a route handler pay for loading Next's server modules
    // on first use, which under a full parallel run can pass the 5 s default
    // and fail a test whose logic is fine.
    testTimeout: 15_000,
    include: ['tests/**/*.test.ts'],
    // The RLS suite and the coach route's live end-to-end test both need a
    // real Supabase project and real credentials, so they run separately via
    // `npm run test:rls` / `npm run test:coach-route`. Keeping them out of
    // the default run means `npm test` stays fast, offline and deterministic.
    exclude: ['tests/rls/**', 'tests/coach-route.test.ts'],
  },
});
