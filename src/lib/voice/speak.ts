/**
 * Reading Buddy's replies aloud.
 *
 * Inside the Android app the WebView's speechSynthesis is unreliable, so the
 * phone's own text-to-speech is used through @capacitor-community/text-to-speech
 * (imported lazily, like the other native bridges). In a browser, the Web
 * Speech API's speechSynthesis does the job. Indian English voice either way.
 */

const LANG = 'en-IN';
const MAX = 600;

/** The words of a reply, without markdown, emoji or list markers, capped for listening. */
export function speakable(text: string): string {
  const plain = text
    .replace(/[*_`#>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= MAX) return plain;
  const cut = plain.slice(0, MAX);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : MAX);
}

function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() ?? false;
}

export async function speak(text: string): Promise<void> {
  const words = speakable(text);
  if (!words) return;
  try {
    if (isNative()) {
      const { TextToSpeech } = await import('@capacitor-community/text-to-speech');
      await TextToSpeech.stop();
      await TextToSpeech.speak({ text: words, lang: LANG, rate: 1.0 });
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(words);
    u.lang = LANG;
    const voice = synth.getVoices().find((v) => v.lang === LANG);
    if (voice) u.voice = voice;
    synth.speak(u);
  } catch {
    // Reading aloud is a nicety; a phone without a voice just stays quiet.
  }
}

export async function stopSpeaking(): Promise<void> {
  try {
    if (isNative()) {
      const { TextToSpeech } = await import('@capacitor-community/text-to-speech');
      await TextToSpeech.stop();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Nothing to stop.
  }
}
