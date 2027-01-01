/**
 * Says a reply out loud with the device's own voice and moves the mouth
 * while it speaks. No voice (or muted): the mouth still moves for about as
 * long as the line takes to read. A private custom TTS, when set, plays the
 * returned audio and opens the mouth from its loudness.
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

/** Mouth opening 0–1 from a time-domain analyser buffer. */
export function mouthFromTimeDomain(samples: Uint8Array): number {
  let sum = 0;
  for (const sample of samples) {
    const value = (sample - 128) / 128;
    sum += value * value;
  }
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 4);
}

export type Viseme = 'aa' | 'ih' | 'ou';

/** One vowel shape from analyser frequency bands: ou low, aa mid, ih high. */
export function visemeFromFrequency(
  bins: Uint8Array,
  sampleRate: number
): Viseme {
  const hz = sampleRate / 2 / Math.max(1, bins.length);
  const energy = (from: number, to: number) => {
    let sum = 0;
    const start = Math.max(0, Math.floor(from / hz));
    const end = Math.min(bins.length, Math.ceil(to / hz));
    for (let i = start; i < end; i += 1) sum += bins[i];
    return sum;
  };
  const ou = energy(200, 800);
  const aa = energy(800, 2000);
  const ih = energy(2000, 4500);
  if (ou >= aa && ou >= ih) return 'ou';
  if (ih >= aa && ih >= ou) return 'ih';
  return 'aa';
}

type SpeakOptions = {
  muted: boolean;
  onMouth: (open: number, shape?: Viseme) => void;
  pitch?: number;
  rate?: number;
  /** A voice from `deviceVoices()`; else the first Chinese one. */
  name?: string;
  /** Speak after what is already being said, instead of cutting it off. */
  queue?: boolean;
  /** Use the private custom TTS endpoint when the server has one. */
  tts?: boolean;
  /** Called once when this line ends or is stopped. */
  onEnd?: () => void;
};

let audio: AudioContext | undefined;
let generation = 0;
let chain = Promise.resolve();
let stopPlaying = () => {};
let loading: AbortController | undefined;

function stopCustom() {
  generation += 1;
  loading?.abort();
  loading = undefined;
  stopPlaying();
  stopPlaying = () => {};
  chain = Promise.resolve();
}

async function fetchSpeech(text: string, signal: AbortSignal) {
  const response = await fetch('/api/companion/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  });
  if (!response.ok) throw new Error('tts');
  return response.arrayBuffer();
}

async function playCustom(
  bytes: ArrayBuffer,
  onMouth: (open: number, shape?: Viseme) => void,
  mine: number
) {
  if (mine !== generation) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') await audio.resume();
  const buffer = await audio.decodeAudioData(bytes.slice(0));
  if (mine !== generation) return;
  const source = audio.createBufferSource();
  const analyser = audio.createAnalyser();
  analyser.fftSize = 256;
  source.buffer = buffer;
  source.connect(analyser);
  analyser.connect(audio.destination);
  const samples = new Uint8Array(analyser.fftSize);
  const bins = new Uint8Array(analyser.frequencyBinCount);
  let frame = 0;
  const tick = () => {
    if (mine !== generation) return;
    analyser.getByteTimeDomainData(samples);
    analyser.getByteFrequencyData(bins);
    onMouth(
      mouthFromTimeDomain(samples),
      visemeFromFrequency(bins, audio?.sampleRate ?? 48000)
    );
    frame = requestAnimationFrame(tick);
  };
  await new Promise<void>((resolve, reject) => {
    stopPlaying = () => {
      cancelAnimationFrame(frame);
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      onMouth(0, 'aa');
      resolve();
    };
    source.onended = () => {
      cancelAnimationFrame(frame);
      onMouth(0, 'aa');
      resolve();
    };
    try {
      source.start();
      frame = requestAnimationFrame(tick);
    } catch (cause) {
      reject(cause);
    }
  });
}

function speakDevice(text: string, options: SpeakOptions): () => void {
  const {
    muted,
    onMouth,
    pitch = 1.2,
    rate = 1.05,
    name,
    queue = false,
  } = options;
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
    onMouth(0, 'aa');
    options.onEnd?.();
  };
  const tick = (now: number) => {
    if (done) return;
    if (!voiced && now - started > readTime) return stop();
    // Syllable-like flapping: two waves, never quite the same.
    const t = (now - started) / 1000;
    const shapes: Viseme[] = ['aa', 'ih', 'ou'];
    onMouth(
      Math.max(0, Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.4),
      shapes[Math.floor(t * 8) % 3]
    );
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

export function speak(text: string, options: SpeakOptions): () => void {
  const { muted, onMouth, queue = false, tts = false } = options;
  if (!tts || muted || !text.trim()) return speakDevice(text, options);
  if (!queue) stopCustom();
  const mine = generation;
  loading ??= new AbortController();
  // Ask now so the next line is ready while this one is still playing.
  const pending = fetchSpeech(text, loading.signal);
  void pending.catch(() => {});
  let stopped = false;
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    options.onEnd?.();
  };
  let fallback: (() => void) | undefined;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    fallback?.();
    stopCustom();
    onMouth(0, 'aa');
    finish();
  };
  const run = async () => {
    if (stopped || mine !== generation) return;
    try {
      await playCustom(await pending, onMouth, mine);
      finish();
    } catch {
      if (stopped || mine !== generation) return;
      fallback = speakDevice(text, { ...options, onEnd: finish });
    }
  };
  chain = chain.then(run, run);
  return stop;
}
