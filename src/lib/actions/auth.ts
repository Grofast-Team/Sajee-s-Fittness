'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { supabaseConfigured } from '@/lib/config';
import { loginEmail } from '@/lib/auth/username';

/**
 * Auth server actions.
 *
 * Error messages are deliberately non-specific about *which* credential was
 * wrong. "No account with that email" is a free account-enumeration oracle, and
 * it does not help the honest user any more than "those details did not match"
 * does. Sign-in is by username; see src/lib/auth/username.ts.
 */

export type AuthState = { error?: string; message?: string };

function readCredentials(formData: FormData) {
  const email = loginEmail(String(formData.get('username') ?? ''));
  const password = String(formData.get('password') ?? '');
  return { email, password };
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  if (!supabaseConfigured) {
    return { error: 'Accounts are not available on this deployment — Supabase is not configured.' };
  }

  const { email, password } = readCredentials(formData);
  if (!email || !password) return { error: 'Enter your username and password.' };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: 'Those details did not match. Check them and try again.' };
  }

  revalidatePath('/', 'layout');
  redirect('/dashboard');
}

// There is no sign-up. This is a personal app with one account, created by
// hand; public sign-up is also switched off in Supabase Auth, which is what
// actually stops a stranger calling the API directly.

export async function signOut() {
  if (!supabaseConfigured) redirect('/');
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/login');
}
