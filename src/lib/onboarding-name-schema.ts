import { z } from 'zod';

/**
 * What the minimal signup step accepts. Lives outside
 * src/lib/actions/onboarding-name.ts because a 'use server' file may export
 * only async functions - exporting this from there crashed the action on
 * every call (tests/use-server-exports.test.ts).
 */
export const minimalSignupSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
});
