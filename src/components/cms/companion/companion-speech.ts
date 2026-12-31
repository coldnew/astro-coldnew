/**
 * Says a reply out loud with the device's own voice and moves the mouth
 * while it speaks. No voice (or muted): the mouth still moves for about as
 * long as the line takes to read.
 */
import { nativeApp } from '../offline-photos';

export type DeviceVoice = { id: string; name: string };

/** Chinese voices on this device: the App's own, or the browser's. */
export async function deviceVoices(): Promise<DeviceVoice[]> {
  const app = nativeApp();
  if (app)
    return ((await app.postMessage({ type: 'voices' })) as DeviceVoice[]) ?? [];
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis
    .getVoices()
    .filter((voice) => voice.lang.startsWith('zh'))
    .map((voice) => ({
      id: voice.voiceURI,
      name: `${voice.name}（${voice.lang}）`,
    }));
}

/**
 * Where the finished sentences of a reply that is still coming in end: the
 * position after the last 。！？ (or ! ? …) at or after `from`, else `from`.
 */
export function sentenceEnd(text: string, from: number): number {
  let end = from;
  for (let i = from; i < text.length; i += 1)
    if ('。！？!?…\n'.includes(text[i])) end = i + 1;
  return end;
}

export function speak(
  text: string,
  {
    muted,
    onMouth,
    pitch = 1.2,
    rate = 1.05,
    name,
    queue = false,
  }: {
    muted: boolean;
    onMouth: (open: number) => void;
    pitch?: number;
    rate?: number;
    /** A voice from `deviceVoices()`; else the first Chinese one. */
    name?: string;
    /** Speak after what is already being said, instead of cutting it off. */
    queue?: boolean;
  }
): () => void {
  let done = false;
  let frame = 0;
  const started = performance.now();
  const readTime = Math.min(12000, 400 + text.length * 140);
  const app = nativeApp();
  const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  const voiced = Boolean(app ?? synth) && !muted && text.trim().length > 0;
  const stop = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    onMouth(0);
  };
  const tick = (now: number) => {
    if (done) return;
    if (!voiced && now - started > readTime) return stop();
    // Syllable-like flapping: two waves, never quite the same.
    const t = (now - started) / 1000;
    onMouth(Math.max(0, Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.4));
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  if (voiced && app) {
    // The App speaks natively; its reply comes when the line ends or is cut.
    app
      .postMessage({
        type: 'speak',
        text,
        voice: name ?? '',
        rate,
        pitch,
        queue,
      })
      .then(stop, stop);
    return () => {
      void app.postMessage({ type: 'speakStop' }).catch(() => {});
      stop();
    };
  }
  if (voiced && synth) {
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'zh-TW';
    const voice =
      synth.getVoices().find((v) => name && v.voiceURI === name) ??
      synth.getVoices().find((v) => v.lang === 'zh-TW') ??
      synth.getVoices().find((v) => v.lang.startsWith('zh'));
    if (voice) line.voice = voice;
    line.rate = rate;
    line.pitch = pitch;
    line.onend = stop;
    line.onerror = stop;
    if (!queue) synth.cancel();
    synth.speak(line);
  }
  return () => {
    synth?.cancel();
    stop();
  };
}
