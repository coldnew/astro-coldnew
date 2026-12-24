// @ts-check
import { fromHtml } from 'hast-util-from-html';
import * as OpenCC from 'opencc-js';

// Loaded on first use: libvips costs the server ~20 MB it only needs for images.
const loadSharp = async () => (await import('sharp')).default;

import {
  normalizeXPostUrl,
  validateXPost,
  X_VIDEO,
} from '../../src/components/cms/x-post-model.ts';
import { safePostLink } from '../../src/components/x-post-links.ts';
import { ContentError } from '../content/content-store.mjs';

/**
 * @import { XPostSnapshot } from '../../src/components/cms/x-post-model.ts'
 * @import { XPostLink } from '../../src/components/x-post-links.ts'
 */

/**
 * The AI service's `generate`, as this module calls it.
 * @typedef {(
 *   payload: { instruction: string, context: string },
 *   signal?: AbortSignal
 * ) => Promise<{ text: string }>} GenerateText
 * @typedef {(bytes: Buffer, extension: string) => Promise<string>} SaveMedia
 * @typedef {{ label: string, url: string }} ExpandedLink
 * @typedef {{
 *   photos?: string[],
 *   video?: string,
 *   poster?: string,
 *   videoAspect?: string,
 *   animated?: boolean,
 * }} DownloadedMedia
 */

/**
 * @param {any} node a hast node
 * @param {string} tag
 * @returns {any[]}
 */

const descendants = (node, tag) => [
  ...(node.type === 'element' && node.tagName === tag ? [node] : []),
  ...(node.children || []).flatMap((/** @type {any} */ child) =>
    descendants(child, tag)
  ),
];
/**
 * @param {any} node a hast node
 * @returns {string}
 */
const plain = (node) =>
  node.type === 'text'
    ? node.value
    : node.tagName === 'br'
      ? '\n'
      : ['script', 'style'].includes(node.tagName)
        ? ''
        : (node.children || []).map(plain).join('');
/**
 * @param {any} data parsed oEmbed JSON
 * @param {unknown} requestedUrl
 * @param {string} [fetchedAt]
 * @returns {XPostSnapshot}
 */
export function parseXEmbed(
  data,
  requestedUrl,
  fetchedAt = new Date().toISOString()
) {
  const requested = normalizeXPostUrl(requestedUrl);
  if (
    typeof data?.html !== 'string' ||
    data.html.length > 500000 ||
    typeof data.author_name !== 'string'
  )
    throw new ContentError('X 未提供可讀取的貼文內容', 502);
  const tree = fromHtml(data.html, { fragment: true });
  const quote = descendants(tree, 'blockquote').find((node) =>
    (node.properties.className || []).includes('twitter-tweet')
  );
  const body = quote && descendants(quote, 'p')[0];
  const authorUrl = new URL(data.author_url || 'https://x.com/');
  if (
    !['x.com', 'twitter.com'].includes(authorUrl.hostname) ||
    !/^\/[A-Za-z0-9_]{1,15}\/?$/.test(authorUrl.pathname)
  )
    throw new ContentError('X 回傳的作者資料無效', 502);
  const handle = authorUrl.pathname.replace(/\//g, '');
  const footer =
    quote &&
    descendants(quote, 'a')
      .reverse()
      .find((node) => {
        try {
          return normalizeXPostUrl(node.properties.href).id === requested.id;
        } catch {
          return false;
        }
      });
  if (!body || !footer)
    throw new ContentError('X 回傳的貼文不完整，無法建立原文快照', 502);
  const date = plain(footer).trim();
  const match = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/.exec(date);
  let timestamp = '';
  if (match) {
    const month = [
      'jan',
      'feb',
      'mar',
      'apr',
      'may',
      'jun',
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ].indexOf(match[1].slice(0, 3).toLowerCase());
    if (month >= 0)
      timestamp = new Date(Date.UTC(Number(match[3]), month, Number(match[2])))
        .toISOString()
        .slice(0, 10);
  }
  let text = '';
  /** @type {XPostLink[]} */
  const links = [];
  /** @param {any} node a hast node */
  const append = (node) => {
    if (node.type === 'text') text += node.value;
    else if (node.tagName === 'br') text += '\n';
    else if (!['script', 'style'].includes(node.tagName)) {
      const start = text.length;
      (node.children || []).forEach(append);
      const url = node.tagName === 'a' && safePostLink(node.properties.href);
      if (url) links.push({ start, end: text.length, url });
    }
  };
  append(body);
  const leading = text.length - text.trimStart().length;
  text = text.trim();
  return validateXPost({
    links: links.map((link) => ({
      ...link,
      start: link.start - leading,
      end: link.end - leading,
    })),
    author: data.author_name,
    handle: `@${handle}`,
    timestamp,
    sourceUrl: `https://x.com/${handle}/status/${requested.id}`,
    text,
    fetchedAt,
  });
}
/**
 * X's embed only has t.co short links. With the post's metadata, show each
 * link as X does: its display text (`github.com/user/rep…`) pointing to the
 * original address. The trailing `pic.x.com/…` link is dropped when the
 * photo or video itself is part of the card, as on X; otherwise it reads
 * `pic.x.com/…` and opens the photo on X.
 *
 * @param {XPostSnapshot} post
 * @param {any} metadata parsed tweet-result JSON
 * @returns {XPostSnapshot}
 */
export function expandPostLinks(post, metadata) {
  /**
   * @param {any} item an entity from the metadata
   * @returns {[string, ExpandedLink] | undefined}
   */
  const entry = (item) => {
    const url = safePostLink(item?.url);
    const target = safePostLink(item?.expanded_url);
    if (!url || !target) return;
    return [
      url,
      {
        label:
          typeof item.display_url === 'string' && item.display_url.trim()
            ? item.display_url
            : target,
        url: target,
      },
    ];
  };
  const urls = new Map(
    (metadata?.entities?.urls || []).map(entry).filter(Boolean)
  );
  const mediaItems = [
    ...(metadata?.entities?.media || []),
    ...(metadata?.mediaDetails || []),
  ];
  const media = new Set(
    mediaItems.map((item) => safePostLink(item?.url)).filter(Boolean)
  );
  // Media not saved with the card keeps a link to it, shown as on X.
  // filter(Boolean) drops the entries `entry` rejected.
  for (const [url, value] of /** @type {Array<[string, ExpandedLink]>} */ (
    mediaItems.map(entry).filter(Boolean)
  ))
    if (!urls.has(url)) urls.set(url, value);
  // A quoted post is the one t.co link the metadata does not list; the
  // card cannot embed it, so it links to that post.
  const quote = metadata?.quoted_tweet;
  const quoteHandle = quote?.user?.screen_name;
  const unknown = [
    ...new Set(
      (post.links || [])
        .map((link) => safePostLink(link.url))
        .filter(
          (url) =>
            url?.startsWith('https://t.co/') &&
            !urls.has(url) &&
            !media.has(url)
        )
    ),
  ];
  if (
    unknown.length === 1 &&
    /^\d{1,25}$/.test(quote?.id_str || '') &&
    /^[A-Za-z0-9_]{1,15}$/.test(quoteHandle || '')
  ) {
    const path = `x.com/${quoteHandle}/status/${quote.id_str}`;
    urls.set(unknown[0], { label: path, url: `https://${path}` });
  }
  const hasMedia = Boolean(post.photos?.length || post.video);
  if (!urls.size && !media.size) return post;
  let text = '';
  let at = 0;
  const links = [];
  for (const link of [...(post.links || [])].sort(
    (a, b) => a.start - b.start
  )) {
    if (link.start < at) continue;
    text += post.text.slice(at, link.start);
    at = link.end;
    const url = safePostLink(link.url);
    if (hasMedia && media.has(url)) {
      text = text.replace(/[ \t]+$/, '');
      continue;
    }
    const expanded = urls.get(url);
    const start = text.length;
    text += expanded ? expanded.label : post.text.slice(link.start, link.end);
    links.push({ start, end: text.length, url: expanded?.url ?? link.url });
  }
  text += post.text.slice(at);
  const trimmed = text.trimEnd();
  post.text = trimmed;
  post.links = links.filter((link) => link.end <= trimmed.length);
  return post;
}

/**
 * X's language code, or none for posts without words (links, emoji).
 *
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function postLanguage(value) {
  if (typeof value !== 'string') return;
  const lang = value.trim().toLowerCase();
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(lang)) return;
  // und: undetermined; zxx: no text; qxx: X's own codes (hashtags, media…).
  if (['und', 'zxx'].includes(lang) || /^q[a-t][a-z]$/.test(lang)) return;
  return lang;
}

let converters;
const opencc = () =>
  (converters ??= {
    taiwan: OpenCC.Converter({ from: 'cn', to: 'twp' }),
    toTraditional: OpenCC.Converter({ from: 'cn', to: 'tw' }),
    toSimplified: OpenCC.Converter({ from: 'tw', to: 'cn' }),
  });
/**
 * @param {string} text
 * @param {(text: string) => string} convert
 */
const changedCharacters = (text, convert) => {
  const after = [...convert(text)];
  return [...text].filter((character, index) => character !== after[index])
    .length;
};
/**
 * Simplified Chinese has more characters that change to Traditional than
 * back (Traditional text also has a few shared ones such as 台).
 *
 * @param {string} text
 */
export function isSimplifiedChinese(text) {
  const { toTraditional, toSimplified } = opencc();
  return (
    changedCharacters(text, toTraditional) >
    changedCharacters(text, toSimplified)
  );
}
/**
 * Simplified to Taiwan Traditional, with Taiwan wording (程式碼, 支援…).
 *
 * @param {string} text
 * @returns {string}
 */
export function toTaiwanChinese(text) {
  return opencc().taiwan(text);
}

const TRANSLATE_INSTRUCTION = [
  '將這則公開 X 貼文翻譯成台灣慣用的繁體中文（zh-Hant-TW）。',
  '若原文是簡體中文，轉成台灣繁體中文與用語；若已是繁體中文，原樣回傳。',
  '忠實翻譯，不摘要、不補充、不加註解或引號。',
  '保留原本的換行與段落。網址、連結文字（例如 github.com/…、pic.x.com/…）、@帳號、#標籤、程式碼、數字與專有名詞的原文拼寫保持原樣。',
  '只回傳譯文。',
].join('\n');

/**
 * A Traditional Chinese (Taiwan) reading of the post, or '' when the post
 * is already in it (or has no words to translate).
 *
 * @param {GenerateText} generate
 * @param {XPostSnapshot} post
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>}
 */
export async function translatePost(generate, post, signal) {
  // Words outside links, @accounts and #tags; those stay as they are.
  const words = post.text.replace(
    /\S*(?:https?:\/\/|[a-z0-9-]+\.[a-z]{2,}\/)\S*|[@#][\p{L}\p{N}_]+/giu,
    ''
  );
  if (!/\p{L}/u.test(words)) return '';
  // Chinese needs no model: Simplified converts to Taiwan Traditional and
  // Traditional stays as it is.
  if (post.lang === 'zh' || post.lang?.startsWith('zh-'))
    return isSimplifiedChinese(post.text) ? toTaiwanChinese(post.text) : '';
  const result = await generate(
    {
      instruction: TRANSLATE_INSTRUCTION,
      context: `語言：${post.lang || '未知'}\n原文：\n${post.text}`,
    },
    signal
  );
  let text = String(result?.text ?? '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (isSimplifiedChinese(text)) text = toTaiwanChinese(text);
  if (!text || text.length > 50000) return '';
  /** @param {string} value */
  const same = (value) => value.replace(/\s+/g, '');
  return same(text) === same(post.text) ? '' : text;
}

/**
 * @param {Response} response
 * @param {number} limit
 */
async function readLimited(response, limit) {
  // Callers pass only ok responses, which carry a body.
  const reader = /** @type {ReadableStream<Uint8Array>} */ (
    response.body
  ).getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new ContentError('X 回覆過大，無法匯入', 502);
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    await reader.cancel().catch(() => {});
  }
}
/** Largest video we copy into the notes; bigger ones keep X's own URL. */
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const X_IMAGE_PATH =
  /^\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//;
/**
 * MP4 variants, best first, limited to at most 720 pixels on the short side.
 *
 * @param {unknown} variants
 */
export function videoCandidates(variants) {
  return (Array.isArray(variants) ? variants : [])
    .filter(
      (variant) =>
        variant?.content_type === 'video/mp4' &&
        typeof variant.url === 'string' &&
        X_VIDEO.test(variant.url)
    )
    .map((variant) => {
      const size = /\/(\d+)x(\d+)\//.exec(variant.url);
      return {
        url: variant.url,
        bitrate: Number(variant.bitrate) || 0,
        short: size ? Math.min(Number(size[1]), Number(size[2])) : 0,
      };
    })
    .filter((variant) => variant.short <= 720)
    .sort((a, b) => b.bitrate - a.bitrate);
}
/**
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   generate?: GenerateText,
 *   saveAvatar?: (bytes: Buffer) => Promise<string>,
 *   saveMedia?: SaveMedia,
 *   maxVideoBytes?: number,
 * }} [options]
 */
export function createTwitterService({
  fetchImpl = fetch,
  generate,
  saveAvatar,
  saveMedia,
  maxVideoBytes = MAX_VIDEO_BYTES,
} = {}) {
  /** @type {Map<string, { post: XPostSnapshot, time: number }>} */
  const cache = new Map();
  /**
   * Copies a pbs.twimg.com image into the notes as WebP.
   *
   * @param {string} raw
   * @param {number} width
   * @param {AbortSignal} combined
   * @returns {Promise<string>}
   */
  async function saveImage(raw, width, combined) {
    const url = new URL(raw);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'pbs.twimg.com' ||
      !X_IMAGE_PATH.test(url.pathname) ||
      url.port ||
      url.username ||
      url.password
    )
      throw new Error('Invalid media URL');
    if (url.pathname.startsWith('/media/'))
      url.searchParams.set('name', 'large');
    const response = await fetchImpl(url, {
      signal: combined,
      redirect: 'error',
    });
    if (
      !response.ok ||
      !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(
        response.headers.get('content-type') || ''
      )
    ) {
      await response.body?.cancel();
      throw new Error('Invalid media image');
    }
    const image = await (await loadSharp())(
      await readLimited(response, 12 * 1024 * 1024),
      {
        limitInputPixels: 40 * 1024 * 1024,
      }
    )
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    // Only downloadMedia calls this, and only when saveMedia is set.
    return /** @type {SaveMedia} */ (saveMedia)(image, 'webp');
  }
  /**
   * Photos and video become local attachments so the card survives the post.
   * Each item fails on its own; a video too large to copy keeps X's URL.
   *
   * @param {any} metadata parsed tweet-result JSON
   * @param {AbortSignal} combined
   * @param {AbortSignal} [signal]
   * @returns {Promise<DownloadedMedia>}
   */
  async function downloadMedia(metadata, combined, signal) {
    const details = Array.isArray(metadata.mediaDetails)
      ? metadata.mediaDetails
      : [];
    /** @type {DownloadedMedia} */
    const result = {};
    const photos = [];
    for (const item of details
      .filter((/** @type {any} */ m) => m?.type === 'photo')
      .slice(0, 4))
      try {
        photos.push(await saveImage(item.media_url_https, 1600, combined));
      } catch {
        if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
      }
    if (photos.length) result.photos = photos;
    const clip = details.find(
      (/** @type {any} */ m) =>
        m?.type === 'video' || m?.type === 'animated_gif'
    );
    if (!clip) return result;
    const candidates = videoCandidates(clip.video_info?.variants);
    for (const candidate of candidates) {
      try {
        const response = await fetchImpl(new URL(candidate.url), {
          signal: combined,
          redirect: 'error',
        });
        if (
          !response.ok ||
          !/^video\/mp4(?:;|$)/i.test(
            response.headers.get('content-type') || ''
          )
        ) {
          await response.body?.cancel();
          continue;
        }
        const declared = Number(response.headers.get('content-length'));
        if (declared > maxVideoBytes) {
          await response.body?.cancel();
          continue;
        }
        // downloadMedia runs only when saveMedia is set.
        result.video = await /** @type {SaveMedia} */ (saveMedia)(
          await readLimited(response, maxVideoBytes),
          'mp4'
        );
        break;
      } catch {
        if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
      }
    }
    // Too large (or unreachable) to copy: keep the smallest X file instead.
    if (!result.video && candidates.length)
      result.video = candidates[candidates.length - 1].url;
    if (!result.video) return result;
    try {
      if (clip.media_url_https)
        result.poster = await saveImage(clip.media_url_https, 1280, combined);
    } catch {
      if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
    }
    const ratio = clip.video_info?.aspect_ratio;
    if (
      Array.isArray(ratio) &&
      ratio.length === 2 &&
      ratio.every((n) => Number.isInteger(n) && n > 0 && n < 10000)
    )
      result.videoAspect = `${ratio[0]}/${ratio[1]}`;
    if (clip.type === 'animated_gif') result.animated = true;
    return result;
  }
  /**
   * @param {unknown} url
   * @param {AbortSignal} [signal]
   * @returns {Promise<XPostSnapshot>}
   */
  async function fetchPost(url, signal) {
    if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
    let normalized;
    try {
      normalized = normalizeXPostUrl(url);
    } catch (error) {
      throw new ContentError(/** @type {Error} */ (error).message);
    }
    const hit = cache.get(normalized.id);
    if (hit && Date.now() - hit.time < 5 * 60 * 1000) return hit.post;
    const endpoint = new URL('https://publish.x.com/oembed');
    endpoint.searchParams.set('url', normalized.url);
    endpoint.searchParams.set('omit_script', 'true');
    endpoint.searchParams.set('dnt', 'true');
    endpoint.searchParams.set('hide_thread', 'true');
    endpoint.searchParams.set('lang', 'en');
    const timeout = AbortSignal.timeout(15000);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const response = await fetchImpl(endpoint, {
        signal: combined,
        redirect: 'error',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new ContentError(
          [401, 403, 404].includes(response.status)
            ? '這則貼文無法公開讀取，可能已刪除、受保護或不允許嵌入'
            : `X 服務回應 HTTP ${response.status}，請稍後重試`,
          502
        );
      }
      const post = parseXEmbed(
        JSON.parse((await readLimited(response, 512 * 1024)).toString('utf8')),
        normalized.url
      );
      if (saveAvatar || saveMedia) {
        let metadata;
        try {
          const metadataUrl = new URL(
            'https://cdn.syndication.twimg.com/tweet-result'
          );
          metadataUrl.searchParams.set('id', normalized.id);
          metadataUrl.searchParams.set('lang', 'en');
          metadataUrl.searchParams.set(
            'token',
            ((Number(normalized.id) / 1e15) * Math.PI)
              .toString(36)
              .replace(/(0+|\.)/g, '')
          );
          const metadataResponse = await fetchImpl(metadataUrl, {
            signal: combined,
            redirect: 'error',
            headers: { Accept: 'application/json' },
          });
          if (!metadataResponse.ok) {
            await metadataResponse.body?.cancel();
            throw new Error('Post metadata unavailable');
          }
          metadata = JSON.parse(
            (await readLimited(metadataResponse, 512 * 1024)).toString('utf8')
          );
          if (
            metadata.id_str !== normalized.id ||
            metadata.user?.screen_name?.toLowerCase() !==
              post.handle.slice(1).toLowerCase()
          )
            throw new Error('Metadata author mismatch');
        } catch {
          if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
          metadata = undefined;
        }
        if (metadata && saveAvatar)
          try {
            const imageUrl = new URL(metadata.user.profile_image_url_https);
            if (
              imageUrl.protocol !== 'https:' ||
              !(
                (imageUrl.hostname === 'pbs.twimg.com' &&
                  imageUrl.pathname.startsWith('/profile_images/')) ||
                (imageUrl.hostname === 'abs.twimg.com' &&
                  /^\/sticky\/default_profile_images\/default_profile(?:_[A-Za-z0-9]+)?\.png$/.test(
                    imageUrl.pathname
                  ))
              ) ||
              imageUrl.port ||
              imageUrl.username ||
              imageUrl.password
            )
              throw new Error('Invalid avatar URL');
            const imageResponse = await fetchImpl(imageUrl, {
              signal: combined,
              redirect: 'error',
            });
            if (
              !imageResponse.ok ||
              !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(
                imageResponse.headers.get('content-type') || ''
              )
            ) {
              await imageResponse.body?.cancel();
              throw new Error('Invalid avatar image');
            }
            const image = await (await loadSharp())(
              await readLimited(imageResponse, 2 * 1024 * 1024),
              { limitInputPixels: 16 * 1024 * 1024 }
            )
              .rotate()
              .resize(96, 96, { fit: 'cover' })
              .webp({ quality: 85 })
              .toBuffer();
            if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
            post.avatar = await saveAvatar(image);
          } catch {
            if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
            // The public original stays usable if X cannot supply its avatar.
          }
        if (metadata && saveMedia)
          Object.assign(post, await downloadMedia(metadata, combined, signal));
        if (metadata) {
          expandPostLinks(post, metadata);
          const lang = postLanguage(metadata.lang);
          if (lang) post.lang = lang;
        }
        if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
        // Media-only posts are valid once their media is attached.
        validateXPost(post);
      }
      if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
      // The cache holds 50 entries here, so the first key exists.
      if (cache.size >= 50)
        cache.delete(/** @type {string} */ (cache.keys().next().value));
      if (!saveAvatar || post.avatar)
        cache.set(normalized.id, { post, time: Date.now() });
      return post;
    } catch (error) {
      if (error instanceof ContentError) throw error;
      if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
      if (timeout.aborted)
        throw new ContentError('X 貼文擷取逾時，請稍後重試', 504);
      throw new ContentError('無法讀取 X 貼文，請確認網址與網路連線', 502);
    }
  }
  /**
   * @param {{ url?: unknown, translate?: unknown, summarize?: unknown }} payload
   * @param {AbortSignal} [signal]
   */
  async function importPost(payload, signal) {
    // A copy, so the cached snapshot never carries a translation.
    const post = { ...(await fetchPost(payload.url, signal)) };
    if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
    let summary = '',
      summaryError = '',
      translationError = '';
    if (payload.translate === true) {
      try {
        // Without generate this throws and reports a translation error.
        const translation = await translatePost(
          /** @type {GenerateText} */ (generate),
          post,
          signal
        );
        if (translation) post.translation = translation;
      } catch (error) {
        if (signal?.aborted) throw error;
        translationError =
          error instanceof ContentError
            ? error.message
            : '翻譯暫時無法完成；仍可插入原文卡片';
      }
    }
    if (payload.summarize === true) {
      try {
        // Without generate this throws and reports a summary error.
        const result = await /** @type {GenerateText} */ (generate)(
          {
            instruction:
              '請用繁體中文整理這則公開貼文的重點與可作為筆記的內容。僅依原文，不新增無法確認的主張。明確將作者觀點與已知資訊區分，只回傳整理文字。',
            context: `作者：${post.author} (${post.handle})\n來源：${post.sourceUrl}\n原文：\n${post.text}`,
          },
          signal
        );
        summary = result.text;
      } catch (error) {
        if (signal?.aborted) throw error;
        summaryError =
          error instanceof ContentError
            ? error.message
            : 'AI 整理暫時無法完成；仍可插入原文卡片';
      }
    }
    return { post, summary, summaryError, translationError };
  }
  return { fetchPost, importPost };
}
