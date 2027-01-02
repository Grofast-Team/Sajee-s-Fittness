'use client';

import { useState, useSyncExternalStore } from 'react';
import { Loader2, Mic } from 'lucide-react';
import { canDictate, dictate } from '@/lib/voice/dictate';

const noop = () => () => {};

/**
 * A mic that types for you. Tap, speak, and the words land in the box next to
 * it. Hidden on devices that can't do voice typing, so it never shows a button
 * that does nothing.
 */
export function MicButton({
  onText,
  label = 'Speak instead of typing',
  className = '',
}: {
  onText: (text: string) => void;
  label?: string;
  className?: string;
}) {
  // Server render and first paint say "no mic"; the real answer comes after
  // hydration, so the markup never mismatches.
  const supported = useSyncExternalStore(noop, canDictate, () => false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!supported) return null;

  async function listen() {
    if (listening) return;
    setNote(null);
    setListening(true);
    const result = await dictate();
    setListening(false);
    if (result.ok) onText(result.text);
    else if (result.reason !== 'nothing') setNote(result.message);
  }

  return (
    <span className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={listen}
        aria-label={listening ? 'Listening…' : label}
        aria-pressed={listening}
        title={label}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors"
        style={{
          background: listening ? 'var(--primary)' : 'var(--primary-light)',
          color: listening ? '#fff' : 'var(--primary)',
        }}
      >
        {listening ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Mic size={18} aria-hidden />}
      </button>
      {note ? (
        <span
          role="status"
          className="absolute right-0 top-full z-10 mt-1 w-max max-w-[16rem] rounded-lg px-2.5 py-1.5 text-[13px]"
          style={{ background: 'var(--primary-dark)', color: '#fff' }}
        >
          {note}
        </span>
      ) : null}
    </span>
  );
}
