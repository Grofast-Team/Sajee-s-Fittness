'use client';

import { useActionState, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Alert, Button, Field, Panel, inputClass, inputStyle } from '@/components/ui';
import { signIn, type AuthState } from '@/lib/actions/auth';

/**
 * Sign in. Nothing else: this is a personal app with one account, so there
 * is no sign-up. The submit button reports its own pending state so a slow
 * network never looks like a dead button.
 */
export function AuthForm({ configured }: { configured: boolean }) {
  const [showPassword, setShowPassword] = useState(false);
  const [state, formAction, pending] = useActionState<AuthState, FormData>(signIn, {});

  return (
    <Panel feature className="shadow-(--shadow-lg)">
      <form action={formAction} className="space-y-4">
        <Field label="Username" htmlFor="username">
          <input
            id="username"
            name="username"
            type="text"
            required
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={inputClass}
            style={inputStyle}
          />
        </Field>

        <Field label="Password" htmlFor="password">
          {/*
           * Let people see what they typed: masking turns a mistyped
           * character on a phone into a failed login that cannot be
           * diagnosed. Revealing is opt-in and starts hidden.
           */}
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              className={inputClass}
              // Room for the button, so a long password never runs underneath it.
              style={{ ...inputStyle, paddingRight: 48 }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              // 44px target: this gets tapped one-handed.
              className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center"
              style={{ color: 'var(--fg-subtle)' }}
            >
              {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
        </Field>

        {state.error ? <Alert tone="error">{state.error}</Alert> : null}

        <Button type="submit" fullWidth disabled={pending || !configured}>
          {pending ? (
            <>
              <Loader2 size={18} className="animate-spin" aria-hidden />
              Signing in…
            </>
          ) : (
            'Sign in'
          )}
        </Button>
      </form>

      <p className="mt-4 text-[13px] leading-relaxed" style={{ color: 'var(--fg-subtle)' }}>
        Private app. Your data stays in your account.
      </p>
    </Panel>
  );
}
