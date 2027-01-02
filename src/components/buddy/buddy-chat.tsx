'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { Brain, Loader2, MoreHorizontal, Send, Trash2, Volume2 } from 'lucide-react';
import { MicButton } from '@/components/mic-button';
import { SavedCard, type SavedOutput } from '@/components/buddy/saved-card';
import { appendDictation } from '@/lib/voice/dictate';
import { speak } from '@/lib/voice/speak';
import { clearBuddyChat, setReadAloud } from '@/lib/actions/buddy';
import { KICKOFF } from '@/lib/buddy/kickoff';
import type { InterviewStatus } from '@/lib/engines/buddy';

const MAX = 1000;

type Part = UIMessage['parts'][number];

const textOf = (m: UIMessage) =>
  m.parts
    .map((p) => (p.type === 'text' ? p.text : ''))
    .join(' ')
    .trim();

/** A tool part whose output is a saved spend or meal, shown as a card. */
function savedOutput(p: Part): { toolCallId: string; output: SavedOutput } | null {
  if (p.type !== 'tool-save_spend' && p.type !== 'tool-save_meal') return null;
  const part = p as { state?: string; toolCallId: string; output?: { ok?: boolean } };
  if (part.state !== 'output-available' || !part.output?.ok) return null;
  return { toolCallId: part.toolCallId, output: part.output as SavedOutput };
}

export function BuddyChat({
  initialMessages,
  readAloud: initialReadAloud,
  interviewStatus,
}: {
  initialMessages: UIMessage[];
  readAloud: boolean;
  interviewStatus: InterviewStatus;
}) {
  const [draft, setDraft] = useState('');
  const lastSent = useRef('');
  const { messages, sendMessage, status, error, setMessages, clearError } = useChat({
    id: 'buddy',
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: '/api/buddy',
      // The server keeps the history; only the newest message travels.
      prepareSendMessagesRequest: ({ messages: all }) => ({ body: { message: all[all.length - 1] } }),
    }),
    // On failure, give back what was typed so nothing is lost.
    onError: () => setDraft((d) => d || lastSent.current),
  });

  const [readAloud, setRead] = useState(initialReadAloud);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const kicked = useRef(false);
  const busy = status === 'submitted' || status === 'streaming';

  // First visit: Buddy opens the conversation and starts getting to know you.
  useEffect(() => {
    if (kicked.current || initialMessages.length > 0 || interviewStatus !== 'not_started') return;
    kicked.current = true;
    void sendMessage({ text: KICKOFF });
  }, [initialMessages.length, interviewStatus, sendMessage]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status]);

  // Read the reply aloud when it finishes, if switched on.
  const spokenFor = useRef<string | null>(null);
  useEffect(() => {
    if (status !== 'ready' || !readAloud) return;
    const last = messages[messages.length - 1];
    if (last?.role === 'assistant' && spokenFor.current !== last.id) {
      spokenFor.current = last.id;
      void speak(textOf(last));
    }
  }, [status, readAloud, messages]);

  function send() {
    const text = draft.trim();
    if (!text || busy) return;
    clearError();
    lastSent.current = text;
    setDraft('');
    void sendMessage({ text });
  }

  function toggleRead() {
    const next = !readAloud;
    setRead(next);
    start(async () => {
      await setReadAloud(next);
    });
  }

  function clearChat() {
    start(async () => {
      const r = await clearBuddyChat();
      if (r.ok) setMessages([]);
      setConfirmClear(false);
      setMenuOpen(false);
    });
  }

  const shown = messages.filter((m) => !(m.role === 'user' && textOf(m) === KICKOFF));

  return (
    <div className="flex min-h-[calc(100dvh-12rem)] flex-col">
      <div className="mb-3 flex items-center justify-end gap-2">
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-label="Buddy menu"
          onClick={() => setMenuOpen((o) => !o)}
          className="flex size-11 items-center justify-center rounded-full"
          style={{ background: 'var(--primary-light)', color: 'var(--primary)' }}
        >
          <MoreHorizontal size={20} aria-hidden />
        </button>
      </div>

      {menuOpen ? (
        <div
          className="mb-4 space-y-1 rounded-2xl border p-2"
          style={{ borderColor: 'var(--primary-border)', background: 'var(--panel)' }}
        >
          <Link href="/buddy/memory" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium">
            <Brain size={18} aria-hidden /> What Buddy knows about me
          </Link>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-medium">
            <Volume2 size={18} aria-hidden />
            Read replies aloud
            <input
              type="checkbox"
              role="switch"
              checked={readAloud}
              onChange={toggleRead}
              className="ml-auto size-5 accent-[var(--primary)]"
            />
          </label>
          {confirmClear ? (
            <div className="flex items-center gap-2 px-3 py-2 text-[15px]">
              <span className="mr-auto">Clear the chat? Buddy keeps what it knows.</span>
              <button type="button" onClick={() => setConfirmClear(false)} className="min-h-11 px-3 font-medium">
                No
              </button>
              <button
                type="button"
                onClick={clearChat}
                className="min-h-11 rounded-full px-4 font-semibold"
                style={{ background: 'var(--primary)', color: '#fff' }}
              >
                Clear
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium"
            >
              <Trash2 size={18} aria-hidden /> Clear chat
            </button>
          )}
        </div>
      ) : null}

      <ol className="flex flex-1 flex-col gap-3" aria-label="Chat with Buddy" aria-live="polite">
        {shown.map((m) => {
          const text = textOf(m);
          const cards = m.parts.map(savedOutput).filter((c): c is NonNullable<typeof c> => c !== null);
          if (m.role === 'user') {
            return (
              <li
                key={m.id}
                className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md px-4 py-2.5 text-[15px]"
                style={{ background: 'var(--primary)', color: '#fff' }}
              >
                {text}
              </li>
            );
          }
          if (!text && cards.length === 0) return null;
          return (
            <li
              key={m.id}
              className="max-w-[88%] self-start rounded-2xl rounded-bl-md border px-4 py-2.5 text-[15px]"
              style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}
            >
              {text ? (
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap">{text}</p>
                  <button
                    type="button"
                    onClick={() => void speak(text)}
                    aria-label="Read this aloud"
                    className="-m-2 flex size-10 shrink-0 items-center justify-center rounded-full"
                    style={{ color: 'var(--primary)' }}
                  >
                    <Volume2 size={16} aria-hidden />
                  </button>
                </div>
              ) : null}
              {cards.map((c) => (
                <SavedCard key={c.toolCallId} messageId={m.id} toolCallId={c.toolCallId} output={c.output} />
              ))}
            </li>
          );
        })}
        {status === 'submitted' ? (
          <li className="self-start px-2 text-sm" style={{ color: 'var(--fg-subtle)' }}>
            <Loader2 size={16} className="inline animate-spin" aria-hidden /> Buddy is typing…
          </li>
        ) : null}
        {error ? (
          <li role="alert" className="self-start px-2 text-sm" style={{ color: 'var(--danger, #b42318)' }}>
            I couldn&apos;t reply just now — try again.
          </li>
        ) : null}
      </ol>
      <div ref={endRef} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] mt-4 flex items-end gap-2 border-t pt-3 lg:bottom-0"
        style={{ background: 'var(--ground)', borderColor: 'var(--line)' }}
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          maxLength={MAX}
          placeholder="Type or tap the mic…"
          aria-label="Message Buddy"
          className="max-h-32 min-h-11 w-full resize-none rounded-3xl border px-4 py-2.5 text-[16px] outline-none"
          style={{ background: 'var(--panel)', borderColor: 'var(--primary-border)', color: 'var(--fg)' }}
        />
        <MicButton onText={(t) => setDraft((cur) => appendDictation(cur, t, MAX))} />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          aria-label="Send"
          className="flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-45"
          style={{ background: 'var(--primary)', color: '#fff' }}
        >
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />}
        </button>
      </form>
    </div>
  );
}
