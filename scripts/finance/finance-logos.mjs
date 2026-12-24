// @ts-check
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from '../content/content-store.mjs';

/**
 * Stock logos for the investment pages, fetched by the server once per
 * symbol and kept in `dir`: only the ticker is sent, and the phone never
 * contacts the logo host. US tickers as they are; Taiwan codes as listed
 * (`.TW`), else OTC (`.TWO`). A symbol without a logo is retried after a
 * week.
 */
export const LOGO_URL = 'https://financialmodelingprep.com/image-stock';
const MISS_DAYS = 7;
const MAX_BYTES = 300 * 1024;
const TYPES = /** @type {const} */ ({
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
});
/** A Taiwan code (digit first) or a US ticker (letter first). */
export const LOGO_SYMBOL = /^(?:[0-9][A-Z0-9]{3,5}|[A-Z][A-Z0-9.-]{0,9})$/;

/** @param {string} symbol */
export const logoCandidates = (symbol) =>
  /^[0-9]/.test(symbol)
    ? [`${symbol}.TW`, `${symbol}.TWO`]
    : [symbol.replaceAll('.', '-')];

/**
 * The file type from the first bytes; '' for anything else (SVG and HTML
 * included, so nothing scriptable is served).
 *
 * @param {Uint8Array} bytes
 * @returns {keyof typeof TYPES | ''}
 */
export function imageType(bytes) {
  const head = Buffer.from(bytes.subarray(0, 12));
  if (head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return 'png';
  if (head.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  if (
    head.subarray(0, 4).toString('latin1') === 'RIFF' &&
    head.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'webp';
  return '';
}

/** @type {Map<string, Promise<{ bytes: Buffer, type: string }>>} */
const pending = new Map();

/**
 * @param {string} dir cache directory
 * @param {string} symbol
 * @param {{ fetchImpl?: typeof fetch, now?: number }} [options]
 * @returns {Promise<{ bytes: Buffer, type: string }>} 404 without a logo
 */
export function readLogo(dir, symbol, options = {}) {
  if (!LOGO_SYMBOL.test(symbol)) throw new ContentError('代號無效', 400);
  const key = `${dir}\n${symbol}`;
  const running = pending.get(key);
  if (running) return running;
  const job = loadLogo(dir, symbol, options).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

/**
 * @param {string} dir
 * @param {string} symbol
 * @param {{ fetchImpl?: typeof fetch, now?: number }} options
 */
async function loadLogo(dir, symbol, { fetchImpl = fetch, now = Date.now() }) {
  for (const [extension, type] of Object.entries(TYPES))
    try {
      return {
        bytes: await readFile(path.join(dir, `${symbol}.${extension}`)),
        type,
      };
    } catch {
      // Not cached as this type.
    }
  const miss = path.join(dir, `${symbol}.none`);
  const missed = await stat(miss).catch(() => null);
  if (missed && now - missed.mtimeMs < MISS_DAYS * 86400_000)
    throw new ContentError('沒有這檔的標誌', 404);
  for (const name of logoCandidates(symbol)) {
    let response;
    try {
      response = await fetchImpl(
        `${LOGO_URL}/${encodeURIComponent(name)}.png`,
        { signal: AbortSignal.timeout(10000) }
      );
    } catch {
      // Offline: try again on the next view, without remembering a miss.
      throw new ContentError('暫時無法取得標誌', 502);
    }
    if (!response.ok) continue;
    const bytes = Buffer.from(await response.arrayBuffer());
    const extension = bytes.length <= MAX_BYTES ? imageType(bytes) : '';
    if (!extension) continue;
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${symbol}.${extension}`);
    await writeFile(`${file}.tmp`, bytes);
    await rename(`${file}.tmp`, file);
    return { bytes, type: TYPES[extension] };
  }
  await mkdir(dir, { recursive: true });
  await writeFile(miss, '');
  throw new ContentError('沒有這檔的標誌', 404);
}
