// @ts-check
import { createHash } from 'node:crypto';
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
  ico: 'image/x-icon',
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
  if (head.subarray(0, 4).equals(Buffer.from('00000100', 'hex'))) return 'ico';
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

/**
 * Sites of banks, cards and brokers, so a common account shows its logo
 * without asking: the first name fragment found in the account name wins.
 */
const SITES = /** @type {const} */ ([
  ['玉山', 'esunbank.com'],
  ['國泰', 'cathaybk.com.tw'],
  ['台新', 'taishinbank.com.tw'],
  ['Richart', 'richart.tw'],
  ['中信', 'ctbcbank.com'],
  ['中國信託', 'ctbcbank.com'],
  ['富邦', 'fubon.com'],
  ['永豐', 'bank.sinopac.com'],
  ['兆豐', 'megabank.com.tw'],
  ['臺灣銀行', 'bot.com.tw'],
  ['台灣銀行', 'bot.com.tw'],
  ['台銀', 'bot.com.tw'],
  ['第一銀行', 'firstbank.com.tw'],
  ['一銀', 'firstbank.com.tw'],
  ['華南', 'hncb.com.tw'],
  ['合庫', 'tcb-bank.com.tw'],
  ['合作金庫', 'tcb-bank.com.tw'],
  ['土地銀行', 'landbank.com.tw'],
  ['土銀', 'landbank.com.tw'],
  ['彰化', 'bankchb.com'],
  ['彰銀', 'bankchb.com'],
  ['郵局', 'post.gov.tw'],
  ['中華郵政', 'post.gov.tw'],
  ['LINE Bank', 'linebank.com.tw'],
  ['連線銀行', 'linebank.com.tw'],
  ['將來銀行', 'nextbank.com.tw'],
  ['樂天', 'rakuten-bank.com.tw'],
  ['星展', 'dbs.com.tw'],
  ['滙豐', 'hsbc.com.tw'],
  ['匯豐', 'hsbc.com.tw'],
  ['渣打', 'sc.com'],
  ['凱基', 'kgibank.com.tw'],
  ['遠東', 'feib.com.tw'],
  ['元大', 'yuantabank.com.tw'],
  ['聯邦', 'ubot.com.tw'],
  ['新光', 'skbank.com.tw'],
  ['上海商銀', 'scsb.com.tw'],
  ['王道', 'o-bank.com'],
  ['街口', 'jkos.com'],
  ['悠遊卡', 'easycard.com.tw'],
  ['一卡通', 'i-pass.com.tw'],
  ['LINE Pay', 'pay.line.me'],
  ['PayPal', 'paypal.com'],
  ['Wise', 'wise.com'],
  ['Firstrade', 'firstrade.com'],
  ['第一證券', 'firstrade.com'],
  ['盈透', 'interactivebrokers.com'],
  ['IBKR', 'interactivebrokers.com'],
  ['Schwab', 'schwab.com'],
  ['嘉信', 'schwab.com'],
]);

/**
 * The site guessed from an account name ('' when unknown).
 *
 * @param {string} name
 */
export function guessLogoSite(name) {
  const lower = name.toLowerCase();
  return SITES.find(([part]) => lower.includes(part.toLowerCase()))?.[1] ?? '';
}

const DOMAIN = /^(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
const IMAGE_PATH = /\.(png|jpe?g|webp|ico)$/i;

/**
 * An account's logo source as typed: '' (guess from the name), a site
 * (`esunbank.com`, also from a pasted page address) or an https image
 * address ending in .png, .jpg, .webp or .ico.
 *
 * @param {unknown} value
 */
export function logoSource(value) {
  const typed = String(value ?? '').trim();
  if (!typed) return '';
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new ContentError('標誌請填網站（例如 esunbank.com）或圖片網址', 400);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new ContentError('標誌網址只接受 https', 400);
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!DOMAIN.test(host))
    throw new ContentError('標誌請填網站（例如 esunbank.com）或圖片網址', 400);
  if (IMAGE_PATH.test(url.pathname)) {
    url.protocol = 'https:';
    if (url.href.length > 300) throw new ContentError('圖片網址太長', 400);
    return url.href;
  }
  return host;
}

/**
 * Icon addresses a site's home page names, the largest touch icon first,
 * then the usual fixed places.
 *
 * @param {string} html
 * @param {string} base
 */
export function siteIconCandidates(html, base) {
  /** @type {{ href: string, score: number }[]} */
  const found = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase();
    const href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (!rel || !href || !/\bicon\b/.test(rel) || /\.svg(\?|$)/i.test(href))
      continue;
    const size = Number(/\bsizes\s*=\s*["']?(\d+)/i.exec(tag)?.[1] ?? 0);
    const score = (rel.includes('apple-touch-icon') ? 1000 : 0) + size;
    try {
      found.push({ href: new URL(href, base).href, score });
    } catch {
      // A broken href: skip it.
    }
  }
  return [
    ...new Set([
      ...found.sort((a, b) => b.score - a.score).map((item) => item.href),
      new URL('/apple-touch-icon.png', base).href,
      new URL('/favicon.ico', base).href,
    ]),
  ];
}

/**
 * An account's logo, fetched by the server once and cached in `dir`; the
 * phone never contacts the bank. A site is read from the bank's own pages,
 * never through a third-party icon service, so only the bank sees the
 * request. A miss is retried after a week.
 * shortcut: fetches any public https host the owner types; add a private-address check if others can edit accounts.
 *
 * @param {string} dir
 * @param {string} source from logoSource
 * @param {{ fetchImpl?: typeof fetch, now?: number }} [options]
 * @returns {Promise<{ bytes: Buffer, type: string }>}
 */
export function readAccountLogo(dir, source, options = {}) {
  if (!source || source !== logoSource(source))
    throw new ContentError('標誌來源無效', 400);
  const key = `${dir}\naccount:${source}`;
  const running = pending.get(key);
  if (running) return running;
  const job = loadAccountLogo(dir, source, options).finally(() =>
    pending.delete(key)
  );
  pending.set(key, job);
  return job;
}

/**
 * @param {string} dir
 * @param {string} source
 * @param {{ fetchImpl?: typeof fetch, now?: number }} options
 */
async function loadAccountLogo(
  dir,
  source,
  { fetchImpl = fetch, now = Date.now() }
) {
  const name = `account-${createHash('sha256').update(source).digest('hex').slice(0, 20)}`;
  for (const [extension, type] of Object.entries(TYPES))
    try {
      return {
        bytes: await readFile(path.join(dir, `${name}.${extension}`)),
        type,
      };
    } catch {
      // Not cached as this type.
    }
  const miss = path.join(dir, `${name}.none`);
  const missed = await stat(miss).catch(() => null);
  if (missed && now - missed.mtimeMs < MISS_DAYS * 86400_000)
    throw new ContentError('找不到這個帳戶的標誌', 404);
  /** @param {string} url */
  const get = (url) =>
    fetchImpl(url, {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'Mozilla/5.0 (notes finance logo)' },
    });
  let candidates = [source];
  if (!source.startsWith('https://')) {
    // Many banks answer only on www (the source is kept without it).
    let reached = false;
    candidates = [];
    for (const base of [`https://${source}/`, `https://www.${source}/`]) {
      const page = await get(base).catch(() => null);
      if (!page) continue;
      reached = true;
      const html = page.ok ? (await page.text()).slice(0, 512 * 1024) : '';
      candidates = siteIconCandidates(html, page.url || base);
      if (page.ok) break;
    }
    if (!reached) throw new ContentError('暫時無法取得標誌', 502);
  }
  for (const url of candidates.slice(0, 6)) {
    const response = await get(url).catch(() => null);
    if (!response?.ok) continue;
    const bytes = Buffer.from(await response.arrayBuffer());
    const extension = bytes.length <= MAX_BYTES ? imageType(bytes) : '';
    if (!extension) continue;
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${name}.${extension}`);
    await writeFile(`${file}.tmp`, bytes);
    await rename(`${file}.tmp`, file);
    return { bytes, type: TYPES[extension] };
  }
  await mkdir(dir, { recursive: true });
  await writeFile(miss, '');
  throw new ContentError('找不到這個帳戶的標誌', 404);
}
