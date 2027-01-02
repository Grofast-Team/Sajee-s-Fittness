'use client';

import { useState, useTransition } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Alert, Button, inputClass, inputStyle } from '@/components/ui';
import { MicButton } from '@/components/mic-button';
import { appendDictation } from '@/lib/voice/dictate';

interface CoachAnswer {
  kind: string;
  [key: string]: unknown;
}

interface CoachApiResponse {
  reply: string;
  answer: CoachAnswer | null;
  suggestedActions: { label: string; action: string }[];
}

/**
 * A single request/response turn with /api/coach - not a persisted thread.
 * Each chip or typed message is its own independent question, matching how
 * the chips have always been presented on this page.
 */
export function CoachChat({ prompts }: { prompts: string[] }) {
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CoachApiResponse | { error: string } | null>(null);

  function ask(text: string) {
    setMessage(text);
    startTransition(async () => {
      try {
        const res = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
        });
        const body = await res.json();
        startTransition(() => {
          setResult(res.ok ? body : { error: body.message ?? 'Something went wrong.' });
        });
      } catch {
        startTransition(() => setResult({ error: 'Could not reach the coach. Please try again.' }));
      }
    });
  }

  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {prompts.map((p) => (
          <li key={p}>
            <button
              type="button"
              disabled={pending}
              onClick={() => ask(p)}
              className="rounded-full px-3 py-2 text-sm disabled:opacity-50"
              style={{ background: 'var(--primary-light)', color: 'var(--primary-dark)' }}
            >
              {p}
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex gap-2">
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ask the coach anything..."
          aria-label="Ask the coach"
          maxLength={500}
          className={inputClass}
          style={inputStyle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && message.trim() && !pending) ask(message.trim());
          }}
        />
        <MicButton onText={(t) => setMessage((cur) => appendDictation(cur, t, 500))} />
        <Button aria-label="Send" disabled={pending || !message.trim()} onClick={() => ask(message.trim())}>
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />}
        </Button>
      </div>

      <div aria-live="polite">
      {pending ? (
        <p className="mt-4 text-sm" style={{ color: 'var(--fg-subtle)' }}>
          Thinking...
        </p>
      ) : result && 'error' in result ? (
        <div className="mt-4">
          <Alert tone="error">{result.error}</Alert>
        </div>
      ) : result ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm">{result.reply}</p>
          {renderAnswerCard(result.answer)}
        </div>
      ) : null}
      </div>
    </div>
  );
}

/**
 * The struct's own numbers, shown plainly - never just the model's prose.
 * Keeps this file's job to "display what the server decided", not to
 * reformat facts the server already computed correctly.
 */
function renderAnswerCard(answer: CoachAnswer | null) {
  if (!answer) return null;

  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4 text-[13px]" key={label}>
      <dt style={{ color: 'var(--fg-subtle)' }}>{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );

  switch (answer.kind) {
    case 'single_food':
      return (
        <dl className="space-y-1 rounded-[10px] p-3" style={{ background: 'var(--bg)' }}>
          {row('Food', answer.name as string)}
          {row('Portion', `${answer.grams as number} g`)}
          {row('Energy', `${answer.kcal as number} kcal`)}
          {row('Protein', `${answer.proteinG as number} g`)}
          {row('Today', answer.fitsRemaining ? "Fits in what's left today" : "Goes over what's left today")}
        </dl>
      );
    case 'allergy_conflict':
      return (
        <Alert tone="error">
          {answer.food as string} contains {answer.allergen as string}, which is on your allergy list.
        </Alert>
      );
    case 'diet_conflict':
      return (
        <Alert tone="error">
          {answer.food as string} does not fit your {(answer.diet as string).replace('_', ' ')} diet.
        </Alert>
      );
    case 'food_options':
      return (
        <ul className="space-y-2">
          {(answer.options as { name: string; grams: number; kcal: number; proteinG: number }[]).map((o) => (
            <li key={o.name} className="rounded-[10px] p-3 text-[13px]" style={{ background: 'var(--bg)' }}>
              {o.name} - {o.grams} g, {o.kcal} kcal, {o.proteinG} g protein
            </li>
          ))}
        </ul>
      );
    case 'substitution':
      return (
        <p className="text-[13px]" style={{ color: 'var(--fg-muted)' }}>
          Swap {answer.original as string} for {answer.substitute as string} (ratio {answer.ratio as number}:1).
          {answer.note ? ` ${answer.note as string}` : null}
        </p>
      );
    case 'workout':
      return (
        <dl className="space-y-1 rounded-[10px] p-3" style={{ background: 'var(--bg)' }}>
          {row('Workout', answer.name as string)}
          {row('Time', `${answer.minutes as number} minutes`)}
        </dl>
      );
    case 'recovery':
      return (
        <div className="text-[13px]" style={{ color: 'var(--fg-muted)' }}>
          <p className="font-medium">{answer.headline as string}</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {(answer.steps as string[]).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      );
    case 'unavailable':
      return (
        <p className="text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
          {answer.reason as string}
        </p>
      );
    default:
      return null;
  }
}
