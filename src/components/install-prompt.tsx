'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui';

/**
 * "Install My Buddy" - a one-tap install on Android.
 *
 * Chrome fires `beforeinstallprompt` when the site is installable (the
 * manifest in src/app/manifest.ts) and not installed yet. The event is held
 * back and replayed when the button is tapped, which opens Chrome's own
 * install dialog. Nothing shows when the browser never fires it - already
 * installed, opened from the home-screen icon, or a browser that cannot
 * install - so the card never offers something that will not work.
 *
 * "Not now" hides it for a week rather than for good, so a mis-tap is not
 * permanent.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISSED_KEY = 'install-prompt-dismissed-at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

function snoozed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return Number.isFinite(at) && Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

export function InstallPrompt({ aboveNav = false }: { aboveNav?: boolean }) {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      if (!snoozed()) setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!event) return null;

  async function install() {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    // A prompt can be used once; Chrome fires a fresh event if it is still
    // installable after a dismissal.
    setEvent(null);
  }

  function notNow() {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // Private mode: it simply comes back next visit.
    }
    setEvent(null);
  }

  return (
    <div
      role="region"
      aria-label="Install the app"
      className={`fixed inset-x-3 z-40 mx-auto flex max-w-md items-center gap-3 p-3 pl-4 ${
        aboveNav ? 'lg:bottom-6' : ''
      }`}
      style={{
        bottom: aboveNav
          ? 'calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 12px)'
          : 'calc(env(safe-area-inset-bottom) + 16px)',
        background: 'var(--accent-surface)',
        color: '#ffffff',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a 40px static icon */}
      <img src="/icons/icon-192.png" alt="" width={40} height={40} className="rounded-[10px]" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">Install My Buddy</p>
        <p className="text-[13px]" style={{ color: '#e3d6f0' }}>
          Opens like an app, from your home screen.
        </p>
      </div>
      <div className="on-accent">
        <Button size="sm" onClick={install}>
          Install
        </Button>
      </div>
      <button
        type="button"
        onClick={notNow}
        aria-label="Not now"
        className="flex h-11 w-8 cursor-pointer items-center justify-center"
        style={{ color: '#e3d6f0' }}
      >
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}
