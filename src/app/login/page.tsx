import Link from 'next/link';
import { AuthForm } from '@/components/auth-form';
import { InstallPrompt } from '@/components/install-prompt';
import { supabaseConfigured } from '@/lib/config';

export const metadata = { title: 'Sign in — My Buddy' };

/**
 * The front door: the name, one line, the form. Nothing to read before
 * signing in - a returning user is here to get in, and a new one learns
 * what the app does by using it, not from a wall of promises beside the
 * password field.
 */
export default function LoginPage() {
  return (
    <main
      id="main"
      className="gutter flex min-h-dvh flex-col items-center justify-center py-12"
      style={{
        background:
          'radial-gradient(120% 60% at 50% 0%, var(--primary-light) 0%, var(--bg) 60%)',
      }}
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p
            className="display text-[28px]"
            style={{ color: 'var(--primary)', letterSpacing: '-0.02em' }}
          >
            My Buddy
          </p>
          <p className="mt-2 text-[15px]" style={{ color: 'var(--fg-muted)' }}>
            Welcome. Sign in to continue.
          </p>
        </div>

        <AuthForm configured={supabaseConfigured} />

        {!supabaseConfigured ? (
          <p className="mt-5 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
            Sign-in is off on this deployment.{' '}
            <Link
              href="/today"
              className="underline underline-offset-4"
              style={{ color: 'var(--primary-dark)' }}
            >
              Try the sample
            </Link>
          </p>
        ) : null}

        <p className="mt-8 text-center text-[12px]" style={{ color: 'var(--fg-subtle)' }}>
          Wellness guidance, not medical advice.
        </p>
      </div>
      <InstallPrompt />
    </main>
  );
}
