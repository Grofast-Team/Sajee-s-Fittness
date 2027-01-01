import Link from 'next/link';
import { AuthForm } from '@/components/auth-form';
import { InstallPrompt } from '@/components/install-prompt';
import { supabaseConfigured } from '@/lib/config';

export const metadata = { title: 'Sign in — My Buddy' };

/**
 * The front door: a deep purple band with the name and one line, then the form. Nothing to read before
 * signing in - a returning user is here to get in, and a new one learns
 * what the app does by using it, not from a wall of promises beside the
 * password field.
 */
export default function LoginPage() {
  return (
    <main id="main" className="flex min-h-dvh flex-col" style={{ background: 'var(--bg)' }}>
      <div
        className="on-accent gutter pb-20 pt-16 text-center"
        style={{
          background: 'linear-gradient(160deg, #2a0a47 0%, #3d1163 100%)',
          borderBottomLeftRadius: 'var(--radius-feature)',
          borderBottomRightRadius: 'var(--radius-feature)',
        }}
      >
        <p className="display text-[32px]" style={{ color: '#ffffff', letterSpacing: '-0.02em' }}>
          My Buddy
        </p>
        <p className="mt-2 text-[15px]" style={{ color: 'var(--fg-muted)' }}>
          Welcome. Sign in to continue.
        </p>
      </div>

      <div className="gutter -mt-12 flex w-full flex-1 flex-col items-center pb-12">
      <div className="w-full max-w-sm">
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
      </div>
      <InstallPrompt />
    </main>
  );
}
