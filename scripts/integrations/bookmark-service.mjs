// @ts-check
import { fromHtml } from 'hast-util-from-html';

// Loaded on first use: libvips costs the server ~20 MB it only needs for images.
const loadSharp = async () => (await import('sharp')).default;

import { ContentError } from '../content/content-store.mjs';

const PAGE_LIMIT = 2 * 1024 * 1024;
const IMAGE_LIMIT = 10 * 1024 * 1024;
const TIMEOUT = 10_000;

/**
 * The first `limit` bytes of a response body; larger bodies are an error.
 *
 * @param {Response} response
 * @param {number} limit
 */
async function readLimited(response, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error('too large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * A web URL a bookmark may point to, or a 400.
 *
 * @param {unknown} value
 */
export function bookmarkUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    throw new ContentError('請輸入完整網址（https://…）', 400);
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new ContentError('只能建立 http／https 網址的書籤', 400);
  url.hash = '';
  return url;
}

const clip = (/** @type {unknown} */ value, /** @type {number} */ length) => {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
};

/**
 * Title, description, image and site name from a page's HTML head.
 *
 * @param {string} html
 * @param {string | URL} base
 */
export function readOpenGraph(html, base) {
  const tree = fromHtml(html);
  /** @type {Map<string, string>} */
  const meta = new Map();
  let title = '';
  /** @param {any} node a hast node */
  const walk = (node) => {
    if (node.type === 'element') {
      if (node.tagName === 'meta') {
        const key = String(
          node.properties.property ?? node.properties.name ?? ''
        ).toLowerCase();
        if (
          key &&
          !meta.has(key) &&
          typeof node.properties.content === 'string'
        )
          meta.set(key, node.properties.content);
      } else if (node.tagName === 'title' && !title)
        title = (node.children ?? [])
          .map((/** @type {any} */ child) =>
            child.type === 'text' ? child.value : ''
          )
          .join('');
      // The body never holds a page's metadata.
      if (node.tagName === 'body') return;
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  const pick = (/** @type {string[]} */ ...keys) =>
    keys.map((key) => meta.get(key)).find(Boolean);
  let image;
  const rawImage = pick('og:image:secure_url', 'og:image', 'twitter:image');
  if (rawImage)
    try {
      const resolved = new URL(rawImage, base);
      if (['http:', 'https:'].includes(resolved.protocol))
        image = resolved.href;
    } catch {}
  return {
    title: clip(pick('og:title', 'twitter:title') || title, 200),
    description: clip(
      pick('og:description', 'twitter:description', 'description'),
      300
    ),
    site: clip(pick('og:site_name') || new URL(base).hostname, 80),
    image,
  };
}

/**
 * The place a Google Maps address names, from `/maps/place/<name>` or `?q=`;
 * its page only ever says "Google Maps", so the card shows the place instead.
 *
 * @param {string} href the address after redirects (maps.app.goo.gl expands to it)
 */
export function mapsPlace(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return '';
  }
  if (
    !/^(?:www\.)?google\.[a-z.]+$|^maps\.google\.[a-z.]+$/.test(url.hostname) ||
    !(url.pathname.startsWith('/maps') || url.hostname.startsWith('maps.'))
  )
    return '';
  const place = /\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1];
  const name = place
    ? decodeURIComponent(place.replace(/\+/g, ' '))
    : (url.searchParams.get('q') ?? url.searchParams.get('query') ?? '');
  // A bare "lat,lng" is not a name worth showing.
  return /^-?[\d.]+,\s*-?[\d.]+$/.test(name.trim()) ? '' : clip(name, 200);
}

/**
 * The charset a response declares, in its header or its first bytes.
 *
 * @param {Buffer} bytes
 * @param {string} contentType
 */
function decode(bytes, contentType) {
  const declared =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(
      bytes.subarray(0, 2048).toString('latin1')
    )?.[1];
  try {
    return new TextDecoder(declared || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/**
 * Bookmark cards are made on the server: the page is fetched once, its Open
 * Graph image is copied into the notes (content-hashed WebP), and readers'
 * browsers never load the third-party site.
 *
 * @param {{ fetchImpl?: typeof fetch, saveImage: (bytes: Buffer) => Promise<string> }} options
 */
export function createBookmarkService({ fetchImpl = fetch, saveImage }) {
  /**
   * @param {string} source
   * @param {AbortSignal} signal
   */
  async function copyImage(source, signal) {
    try {
      const response = await fetchImpl(source, {
        signal,
        headers: { Accept: 'image/*' },
      });
      if (
        !response.ok ||
        !/^image\/(?:jpeg|png|webp|gif|avif)(?:;|$)/i.test(
          response.headers.get('content-type') || ''
        )
      ) {
        await response.body?.cancel?.().catch(() => {});
        return undefined;
      }
      const image = await (await loadSharp())(
        await readLimited(response, IMAGE_LIMIT),
        {
          limitInputPixels: 40 * 1024 * 1024,
        }
      )
        .rotate()
        .resize({ width: 720, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      return await saveImage(image);
    } catch {
      // A card without its picture is still a useful card.
      return undefined;
    }
  }
  /** @param {unknown} value */
  async function preview(value) {
    const url = bookmarkUrl(value);
    const signal = AbortSignal.timeout(TIMEOUT);
    let response;
    try {
      response = await fetchImpl(url, {
        signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'User-Agent': 'Mozilla/5.0 (compatible; notes-bookmark/1.0)',
        },
      });
    } catch {
      throw new ContentError('無法連線到這個網址', 502);
    }
    const type = response.headers.get('content-type') || '';
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      throw new ContentError(`網站回應 ${response.status}`, 502);
    }
    // Not a web page (a PDF, an image…): a card with just the address.
    if (!/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(type)) {
      await response.body?.cancel?.().catch(() => {});
      return { url: url.href, title: '', description: '', site: url.hostname };
    }
    let html;
    try {
      html = decode(await readLimited(response, PAGE_LIMIT), type);
    } catch {
      throw new ContentError('網頁太大，無法讀取', 502);
    }
    const graph = readOpenGraph(html, response.url || url.href);
    const image = graph.image && (await copyImage(graph.image, signal));
    const place = mapsPlace(response.url || url.href);
    return {
      url: url.href,
      title: place || graph.title,
      description: place ? '' : graph.description,
      site: place ? 'Google 地圖' : graph.site,
      ...(image ? { image } : {}),
    };
  }
  return { preview };
}
