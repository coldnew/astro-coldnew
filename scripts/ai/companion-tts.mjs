// @ts-check
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from '../content/content-errors.mjs';
import { providerKind } from './ai-service.mjs';

const MAX_AUDIO = 8 * 1024 * 1024;
const MAX_TEXT = 1000;

/** @typedef {{ url: string, refAudio: string }} TtsSettings */

/** @param {string} root */
const settingsFile = (root) => path.join(root, 'tts.json');

/**
 * A custom TTS URL: empty, or HTTP(S) on this machine or a private network.
 * @param {unknown} value
 * @returns {string}
 */
export function cleanTtsUrl(value) {
  const input = String(value ?? '').trim();
  if (!input) return '';
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new ContentError('語音網址無效');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search
  )
    throw new ContentError('請使用不含帳密、查詢參數的 HTTP(S) 語音網址');
  if (providerKind(url.href) !== 'local')
    throw new ContentError(
      '自訂語音只能用本機或內網的端點（例如 http://127.0.0.1:9880/tts）',
      400
    );
  return url.href;
}

/** @param {unknown} value */
function cleanRefAudio(value) {
  const text = String(value ?? '').trim();
  if (text.length > 500) throw new ContentError('參考音檔路徑太長');
  return text;
}

/** @param {string} root @returns {Promise<TtsSettings>} */
export async function readTtsSettings(root) {
  try {
    const raw = JSON.parse(await readFile(settingsFile(root), 'utf8'));
    return {
      url: typeof raw.url === 'string' ? raw.url : '',
      refAudio: typeof raw.refAudio === 'string' ? raw.refAudio : '',
    };
  } catch (error) {
    if (/** @type {{ code?: string }} */ (error).code === 'ENOENT')
      return { url: '', refAudio: '' };
    return { url: '', refAudio: '' };
  }
}

/**
 * @param {string} root
 * @param {{ url?: unknown, refAudio?: unknown }} value
 * @returns {Promise<TtsSettings>}
 */
export async function writeTtsSettings(root, value) {
  const next = {
    url: cleanTtsUrl(value.url),
    refAudio: cleanRefAudio(value.refAudio),
  };
  await mkdir(root, { recursive: true });
  const file = settingsFile(root);
  const temp = `${file}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(next)}\n`);
  await rename(temp, file);
  return next;
}

/** @param {Buffer} audio */
function looksLikeAudio(audio) {
  if (audio.length < 12) return false;
  const head = audio.subarray(0, 4).toString('ascii');
  return (
    head === 'RIFF' ||
    head === 'OggS' ||
    head === 'fLaC' ||
    head === 'ID3' ||
    (audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0)
  );
}

/**
 * Ask the private TTS server for one line. GPT-SoVITS gets its usual fields;
 * a simpler server can ignore the extras and read `text`.
 * @param {string} root
 * @param {unknown} text
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ audio: Buffer, type: string }>}
 */
export async function synthesizeSpeech(root, text, signal) {
  const line = String(text ?? '').trim();
  if (!line) throw new ContentError('沒有要念的句子');
  if (line.length > MAX_TEXT) throw new ContentError('這一句太長了');
  const settings = await readTtsSettings(root);
  const url = cleanTtsUrl(settings.url);
  if (!url) throw new ContentError('還沒設定自訂語音', 409);
  const timeout = AbortSignal.timeout(30_000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'manual',
      signal: combined,
      body: JSON.stringify({
        text: line,
        text_lang: 'zh',
        prompt_lang: 'zh',
        media_type: 'wav',
        streaming_mode: false,
        ...(settings.refAudio ? { ref_audio_path: settings.refAudio } : {}),
      }),
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new ContentError('自訂語音沒有回應', 502);
  }
  if (response.status >= 300 && response.status < 400)
    throw new ContentError('自訂語音不可重新導向', 502);
  const audio = Buffer.from(await response.arrayBuffer());
  if (!response.ok) throw new ContentError('自訂語音合成失敗', 502);
  if (audio.length > MAX_AUDIO) throw new ContentError('語音檔太大', 502);
  const type = response.headers.get('content-type') ?? '';
  if (!type.startsWith('audio/') && !looksLikeAudio(audio))
    throw new ContentError('自訂語音沒有回傳聲音', 502);
  return {
    audio,
    type: type.startsWith('audio/') ? type : 'audio/wav',
  };
}
