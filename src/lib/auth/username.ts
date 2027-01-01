/**
 * Sign-in is by username. Supabase Auth only knows email addresses, so a
 * username maps to a private address on a domain that never receives mail:
 * "SAJEE@0405" -> "sajee-0405@login.sajees-fittness.app". The account is
 * created already confirmed, and public sign-up is off, so no email is ever
 * sent to it.
 *
 * Something that is already a full email address is passed through
 * unchanged, so an account made with a real address can still sign in.
 *
 * Kept out of the 'use server' actions file: that file may export only async
 * functions (tests/use-server-exports.test.ts).
 */
export const LOGIN_DOMAIN = 'login.sajees-fittness.app';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function loginEmail(username: string): string | null {
  const typed = username.trim().toLowerCase();
  if (EMAIL.test(typed)) return typed;

  const slug = typed.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug ? `${slug}@${LOGIN_DOMAIN}` : null;
}
