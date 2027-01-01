import { describe, expect, it } from 'vitest';
import { loginEmail } from '@/lib/auth/username';

describe('loginEmail', () => {
  it('turns a username into its private sign-in address, case-insensitively', () => {
    expect(loginEmail('SAJEE@0405')).toBe('sajee-0405@login.sajees-fittness.app');
    expect(loginEmail('  sajee@0405 ')).toBe('sajee-0405@login.sajees-fittness.app');
  });

  it('leaves a real email address alone, so older accounts can still sign in', () => {
    expect(loginEmail('Someone@Example.com')).toBe('someone@example.com');
  });

  it('returns null for an empty username', () => {
    expect(loginEmail('   ')).toBeNull();
    expect(loginEmail('@@')).toBeNull();
  });
});
