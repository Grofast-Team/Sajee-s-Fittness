'use client';

import { useRef, useState, useTransition } from 'react';
import { Loader2, PenLine } from 'lucide-react';
import { Alert, inputStyle } from '@/components/ui';
import { MicButton } from '@/components/mic-button';
import { appendDictation } from '@/lib/voice/dictate';
import { CATEGORIES, formatRupees, parseAmountToPaise } from '@/lib/engines/money';
import { logSpend, type MoneyResult } from '@/lib/actions/money';

/**
 * Adding a spend.
 *
 * The user said they want to record everything, down to a bus fare. That
 * decision is the whole design brief: a form with four fields and a Save
 * button gets abandoned inside a week for small amounts, and the totals then
 * quietly understate reality while looking complete.
 *
 * So this is two actions. Type the amount, tap what it was for — the tap is
 * the save. No date picker (today is nearly always right, and it can be
 * corrected in the list), no note field in the way (it is there, folded away,
 * for the times it matters).
 */

/*
 * The categories offered first.
 *
 * Everyday, small, frequent things — which is exactly what goes unrecorded.
 * Rent gets remembered without help; a ₹15 bus fare does not.
 */
const QUICK = ['groceries', 'eating_out', 'transport', 'phone_internet', 'household', 'medical'];

export function SpendEntry({
  canSave,
  recentTopics = [],
}: {
  canSave: boolean;
  /** The person's own topics used lately, offered as one-tap buttons. */
  recentTopics?: string[];
}) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // The person's own topic, when none of the buttons fit. Null when closed.
  const [ownTopic, setOwnTopic] = useState<string | null>(null);
  // Which button was tapped, for its spinner. Cleared in the same commit as the
  // refreshed month, so the ring and "₹X recorded" change together.
  const [saving, setSaving] = useState<string | null>(null);
  const [state, setState] = useState<MoneyResult | null>(null);
  const [, startTransition] = useTransition();
  const amountRef = useRef<HTMLInputElement>(null);

  const paise = parseAmountToPaise(amount);
  const ready = paise !== null && canSave;

  function save(category: string, topic?: string) {
    if (paise === null) return;
    setSaving(topic ? `topic:${topic.toLowerCase()}` : category);
    setState(null);

    startTransition(async () => {
      const result = await logSpend({
        amountPaise: paise,
        category,
        note: note.trim() || undefined,
        topic: topic?.trim() || undefined,
      });

      // Wrapped again: state set after an await is not part of the outer
      // transition, and would otherwise land before the new total does.
      startTransition(() => {
        setState(result);
        if (result.ok) {
          setAmount('');
          setNote('');
          setOwnTopic(null);
        }
        setSaving(null);
      });

      // Straight back to the amount box: recording two things in a row is the
      // normal case, not the exception.
      if (result.ok) amountRef.current?.focus();
    });
  }

  return (
    <div>
      <label htmlFor="spend-amount" className="block text-sm font-medium">
        How much did you spend?
      </label>

      <div className="mt-2 flex items-center gap-2">
        <span className="data text-[28px] font-semibold" style={{ color: 'var(--fg-subtle)' }}>
          ₹
        </span>
        <input
          id="spend-amount"
          ref={amountRef}
          // `inputMode="decimal"` gives a phone the numeric keypad with a
          // decimal point, which is the whole keyboard this screen needs.
          inputMode="decimal"
          type="text"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          aria-describedby="spend-hint"
          className="data min-h-14 w-full border px-3 text-[28px] font-semibold outline-none"
          style={inputStyle}
        />
      </div>

      <p id="spend-hint" className="mt-1.5 text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
        {paise !== null
          ? `${formatRupees(paise)} — now tap what it was for.`
          : 'Type the amount, then tap what it was for. That saves it.'}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CATEGORIES.filter((c) => QUICK.includes(c.id)).map((c) => (
          <CategoryButton
            key={c.id}
            emoji={c.emoji}
            label={c.label}
            disabled={!ready || saving !== null}
            busy={saving === c.id}
            onClick={() => save(c.id)}
          />
        ))}
        {/* The person's own topics: filed as "Other" for the money rules, but
            shown and grouped under their own name. */}
        {recentTopics.map((t) => (
          <CategoryButton
            key={`topic:${t}`}
            emoji="✎"
            label={t}
            disabled={!ready || saving !== null}
            busy={saving === `topic:${t.toLowerCase()}`}
            onClick={() => save('other', t)}
          />
        ))}
        <button
          type="button"
          aria-expanded={ownTopic !== null}
          onClick={() => setOwnTopic(ownTopic === null ? '' : null)}
          className="flex min-h-12 items-center gap-2 border border-dashed px-3 text-left text-sm font-medium"
          style={{
            background: ownTopic !== null ? 'var(--primary-light)' : 'var(--surface)',
            borderColor: 'var(--primary-border)',
            borderRadius: 'var(--radius-control)',
            color: 'var(--primary)',
          }}
        >
          <PenLine size={16} aria-hidden /> Your own
        </button>
      </div>

      {ownTopic !== null ? (
        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            autoFocus
            value={ownTopic}
            onChange={(e) => setOwnTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && ready && ownTopic.trim() && saving === null) save('other', ownTopic);
            }}
            maxLength={40}
            placeholder="What was it for? e.g. Petrol"
            aria-label="Your own topic"
            className="min-h-12 w-full border px-3 text-[15px] outline-none"
            style={{ ...inputStyle, borderColor: 'var(--primary)' }}
          />
          <MicButton onText={(t) => setOwnTopic((cur) => appendDictation(cur ?? '', t, 40))} />
          <button
            type="button"
            disabled={!ready || !ownTopic.trim() || saving !== null}
            onClick={() => save('other', ownTopic)}
            className="min-h-12 shrink-0 rounded-full px-5 text-sm font-semibold disabled:opacity-45"
            style={{ background: 'var(--primary)', color: '#fff' }}
          >
            {saving?.startsWith('topic:') ? <Loader2 size={16} className="animate-spin" aria-hidden /> : 'Save'}
          </button>
        </div>
      ) : null}

      {/* Everything else, and the note, out of the way until wanted. */}
      <details className="group mt-3">
        <summary
          className="inline-flex min-h-9 cursor-pointer list-none items-center text-[13px] font-medium"
          style={{ color: 'var(--primary-dark)' }}
        >
          Something else, or add a note
        </summary>

        <div className="mt-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CATEGORIES.filter((c) => !QUICK.includes(c.id)).map((c) => (
              <CategoryButton
                key={c.id}
                emoji={c.emoji}
                label={c.label}
                disabled={!ready || saving !== null}
                busy={saving === c.id}
                onClick={() => save(c.id)}
              />
            ))}
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="What was it? (optional)"
            aria-label="Note"
            className="mt-3 min-h-11 w-full border px-3 text-[15px] outline-none"
            style={inputStyle}
          />
        </div>
      </details>

      {state ? (
        <div className="mt-3">
          {state.ok ? (
            <Alert tone="success">{state.message}</Alert>
          ) : (
            <Alert tone="error">{state.error}</Alert>
          )}
        </div>
      ) : null}

      {!canSave ? (
        <p className="mt-3 text-center text-[13px]" style={{ color: 'var(--fg-subtle)' }}>
          Sign in to record your own spending.
        </p>
      ) : null}
    </div>
  );
}

function CategoryButton({
  emoji,
  label,
  disabled,
  busy,
  onClick,
}: {
  emoji: string;
  label: string;
  disabled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-12 items-center gap-2 border px-3 text-left text-sm font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-45"
      style={{
        background: 'var(--surface)',
        borderColor: 'var(--line-strong)',
        borderRadius: 'var(--radius-control)',
        cursor: disabled ? undefined : 'pointer',
      }}
    >
      {busy ? (
        <Loader2 size={16} className="animate-spin" aria-hidden />
      ) : (
        <span aria-hidden>{emoji}</span>
      )}
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}
