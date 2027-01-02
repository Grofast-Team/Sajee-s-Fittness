/**
 * Voice typing: speak, get text back.
 *
 * Two engines, picked by where the page is running:
 *
 * - Inside the Android app: the phone's own speech recogniser, through
 *   @capacitor-community/speech-recognition. The Android WebView has no
 *   Web Speech API, so the browser route does not exist there.
 * - In a browser (Chrome on the phone or desktop): the Web Speech API.
 *
 * Both are free and need no key. Language is Indian English, which writes
 * Tanglish in Latin letters ("2 dosa saaptaen") instead of Tamil script — the
 * way the owner actually types.
 *
 * The plugin is imported lazily, like the health bridge, so browser visitors
 * never download it.
 */

export const DICTATION_LANGUAGE = 'en-IN';

export type DictationResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'unsupported' | 'denied' | 'nothing' | 'error'; message: string };

type Cap = { isNativePlatform?: () => boolean };

function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
  return cap?.isNativePlatform?.() ?? false;
}

// Minimal typing for the Web Speech API; it is not in the DOM lib.
interface WebRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function webRecognitionCtor(): (new () => WebRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => WebRecognition;
    webkitSpeechRecognition?: new () => WebRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Can this device do voice typing at all? Used to hide the mic when it can't. */
export function canDictate(): boolean {
  return isNative() || webRecognitionCtor() !== null;
}

/**
 * Put spoken text after what's already typed, with one space between,
 * cut to the box's limit.
 */
export function appendDictation(existing: string, spoken: string, maxLength?: number): string {
  const said = spoken.trim().replace(/\s+/g, ' ');
  if (!said) return existing;
  const before = existing.replace(/\s+$/, '');
  const joined = before ? `${before} ${said}` : said;
  return maxLength ? joined.slice(0, maxLength) : joined;
}

async function dictateNative(): Promise<DictationResult> {
  try {
    const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
    const { available } = await SpeechRecognition.available();
    if (!available) {
      return { ok: false, reason: 'unsupported', message: 'Voice typing is not set up on this phone.' };
    }
    let perm = await SpeechRecognition.checkPermissions();
    if (perm.speechRecognition !== 'granted') perm = await SpeechRecognition.requestPermissions();
    if (perm.speechRecognition !== 'granted') {
      return { ok: false, reason: 'denied', message: 'Allow the microphone for My Buddy to talk.' };
    }
    // popup: Google's own listening sheet. It handles the start/stop and
    // the "didn't catch that" cases better than anything we'd draw.
    const { matches } = await SpeechRecognition.start({
      language: DICTATION_LANGUAGE,
      maxResults: 1,
      partialResults: false,
      popup: true,
      prompt: 'Say it…',
    });
    const text = matches?.[0]?.trim() ?? '';
    return text ? { ok: true, text } : { ok: false, reason: 'nothing', message: "I didn't catch that." };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Closing the sheet or saying nothing comes back as an error; that's not a failure.
    if (/no match|cancel|didn.?t understand/i.test(message)) {
      return { ok: false, reason: 'nothing', message: "I didn't catch that." };
    }
    return { ok: false, reason: 'error', message: 'Voice typing stopped. Try again.' };
  }
}

function dictateWeb(Ctor: new () => WebRecognition): Promise<DictationResult> {
  return new Promise((resolve) => {
    const rec = new Ctor();
    rec.lang = DICTATION_LANGUAGE;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    let settled = false;
    const finish = (r: DictationResult) => {
      if (!settled) {
        settled = true;
        resolve(r);
      }
    };
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ')
        .trim();
      finish(text ? { ok: true, text } : { ok: false, reason: 'nothing', message: "I didn't catch that." });
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        finish({ ok: false, reason: 'denied', message: 'Allow the microphone to talk.' });
      } else if (e.error === 'no-speech' || e.error === 'aborted') {
        finish({ ok: false, reason: 'nothing', message: "I didn't catch that." });
      } else {
        finish({ ok: false, reason: 'error', message: 'Voice typing stopped. Try again.' });
      }
    };
    rec.onend = () => finish({ ok: false, reason: 'nothing', message: "I didn't catch that." });
    rec.start();
  });
}

/** Listen once and return what was said. */
export async function dictate(): Promise<DictationResult> {
  if (isNative()) return dictateNative();
  const Ctor = webRecognitionCtor();
  if (Ctor) return dictateWeb(Ctor);
  return { ok: false, reason: 'unsupported', message: 'Voice typing is not available here.' };
}
