import { afterEach, expect, test, vi } from 'vitest';
import {
  mouthFromTimeDomain,
  sentenceEnd,
  speak,
  visemeFromFrequency,
} from './companion-speech';

test('sentenceEnd finds where the finished sentences of a growing reply end', () => {
  expect(sentenceEnd('嘿嘿，好舒', 0)).toBe(0);
  expect(sentenceEnd('嘿嘿，好舒服。我們去', 0)).toBe(7);
  expect(sentenceEnd('嘿嘿，好舒服。我們去看夕陽吧！明', 7)).toBe(15);
  expect(sentenceEnd('好舒服。', 4)).toBe(4);
  expect(sentenceEnd('Really? Yes!', 0)).toBe(12);
});

test('mouthFromTimeDomain opens with loud samples and stays shut in silence', () => {
  expect(mouthFromTimeDomain(Uint8Array.from({ length: 32 }, () => 128))).toBe(
    0
  );
  expect(
    mouthFromTimeDomain(Uint8Array.from({ length: 32 }, () => 255))
  ).toBeGreaterThan(0.8);
});

test('visemeFromFrequency picks ou, aa or ih from the loudest band', () => {
  const bins = (from: number, to: number) => {
    const data = new Uint8Array(128);
    const hz = 48000 / 2 / data.length;
    for (let i = Math.floor(from / hz); i < Math.ceil(to / hz); i += 1)
      data[i] = 200;
    return data;
  };
  expect(visemeFromFrequency(bins(200, 800), 48000)).toBe('ou');
  expect(visemeFromFrequency(bins(800, 2000), 48000)).toBe('aa');
  expect(visemeFromFrequency(bins(2000, 4500), 48000)).toBe('ih');
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 30));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function wavBytes() {
  const samples = 80;
  const wav = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(wav);
  const write = (at: number, text: string) => {
    for (let i = 0; i < text.length; i += 1)
      view.setUint8(at + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples * 2, true);
  return wav;
}

function stubSpeechAudio() {
  vi.stubGlobal(
    'requestAnimationFrame',
    (callback: FrameRequestCallback) =>
      setTimeout(() => callback(performance.now()), 0) as unknown as number
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    clearTimeout(id);
  });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      sampleRate = 48000;
      destination = {};
      resume = async () => {};
      decodeAudioData = async () => ({ duration: 0.01 });
      createAnalyser() {
        return {
          fftSize: 256,
          frequencyBinCount: 128,
          connect() {},
          getByteTimeDomainData(samples: Uint8Array) {
            samples.fill(128);
          },
          getByteFrequencyData(bins: Uint8Array) {
            bins.fill(0);
          },
        };
      }
      createBufferSource() {
        const source = {
          buffer: null as unknown,
          onended: null as (() => void) | null,
          connect() {},
          start() {
            queueMicrotask(() => source.onended?.());
          },
          stop() {},
        };
        return source;
      }
    }
  );
}

test('custom speech asks for the next line before the current line ends', async () => {
  stubSpeechAudio();
  const asked: string[] = [];
  let releaseFirst: (() => void) | undefined;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const text = JSON.parse(String(init?.body ?? '{}')).text as string;
      asked.push(text);
      if (text === '第一句。') await firstGate;
      return new Response(wavBytes(), { status: 200 });
    })
  );
  const voice = {
    muted: false,
    tts: true,
    queue: true,
    onMouth: () => {},
  };
  speak('第一句。', voice);
  speak('第二句。', voice);
  await vi.waitFor(() => {
    expect(asked).toEqual(['第一句。', '第二句。']);
  });
  releaseFirst?.();
  await new Promise((resolve) => setTimeout(resolve, 30));
});

test('stopping custom speech aborts a preload that has not played', async () => {
  stubSpeechAudio();
  const aborted: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      const text = JSON.parse(String(init?.body ?? '{}')).text as string;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted.push(text);
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      });
    })
  );
  const stop = speak('還沒播。', {
    muted: false,
    tts: true,
    onMouth: () => {},
  });
  stop();
  await vi.waitFor(() => {
    expect(aborted).toEqual(['還沒播。']);
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
});
