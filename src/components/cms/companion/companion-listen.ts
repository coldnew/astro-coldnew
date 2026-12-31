import { nativeApp } from '../offline-photos';

/** Hold-to-talk: started, then `stop()` gives what was heard. */
export type Listening = { stop: () => Promise<string> };

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognitionClass = new () => Recognition;

const browserRecognition = () =>
  (
    globalThis as {
      SpeechRecognition?: RecognitionClass;
      webkitSpeechRecognition?: RecognitionClass;
    }
  ).SpeechRecognition ??
  (globalThis as { webkitSpeechRecognition?: RecognitionClass })
    .webkitSpeechRecognition;

/** The App listens natively; a browser needs the Web Speech API. */
export const canListen = () => Boolean(nativeApp() ?? browserRecognition());

/** Starts listening; throws with a message the user can act on. */
export async function listen(): Promise<Listening> {
  const app = nativeApp();
  if (app) {
    await app.postMessage({ type: 'listenStart' });
    return {
      stop: async () =>
        String((await app.postMessage({ type: 'listenStop' })) ?? ''),
    };
  }
  const Recognition = browserRecognition();
  if (!Recognition) throw new Error('這個瀏覽器不能語音輸入');
  const recognition = new Recognition();
  recognition.lang = 'zh-TW';
  recognition.continuous = true;
  recognition.interimResults = false;
  let heard = '';
  let failure = '';
  const ended = new Promise<void>((resolve) => {
    recognition.onend = () => resolve();
  });
  recognition.onresult = (event) => {
    heard = Array.from(
      event.results,
      (result) => result[0]?.transcript ?? ''
    ).join('');
  };
  recognition.onerror = (event) => {
    failure = event.error === 'not-allowed' ? '請允許這個網站使用麥克風' : '';
  };
  recognition.start();
  return {
    stop: async () => {
      recognition.stop();
      await ended;
      if (failure) throw new Error(failure);
      return heard;
    },
  };
}
