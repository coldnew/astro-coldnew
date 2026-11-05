import { fromHtml } from 'hast-util-from-html';
import {
  normalizeXPostUrl,
  validateXPost,
} from '../src/components/cms/x-post-model.ts';
import { ContentError } from './content-store.mjs';

const descendants = (node, tag) => [
  ...(node.type === 'element' && node.tagName === tag ? [node] : []),
  ...(node.children || []).flatMap((child) => descendants(child, tag)),
];
const plain = (node) =>
  node.type === 'text'
    ? node.value
    : node.tagName === 'br'
      ? '\n'
      : ['script', 'style'].includes(node.tagName)
        ? ''
        : (node.children || []).map(plain).join('');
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
  return validateXPost({
    author: data.author_name,
    handle: `@${handle}`,
    timestamp,
    sourceUrl: `https://x.com/${handle}/status/${requested.id}`,
    text: plain(body).trim(),
    fetchedAt,
  });
}
export function createTwitterService({ fetchImpl = fetch, generate } = {}) {
  const cache = new Map();
  async function fetchPost(url, signal) {
    if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
    let normalized;
    try {
      normalized = normalizeXPostUrl(url);
    } catch (error) {
      throw new ContentError(error.message);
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
      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 512 * 1024) {
          await reader.cancel();
          throw new ContentError('X 回覆過大，無法匯入', 502);
        }
        chunks.push(value);
      }
      const post = parseXEmbed(
        JSON.parse(Buffer.concat(chunks).toString('utf8')),
        normalized.url
      );
      if (cache.size >= 50) cache.delete(cache.keys().next().value);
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
  async function importPost(payload, signal) {
    const post = await fetchPost(payload.url, signal);
    if (signal?.aborted) throw new ContentError('貼文擷取已取消', 499);
    let summary = '',
      summaryError = '';
    if (payload.summarize === true) {
      try {
        const result = await generate(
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
    return { post, summary, summaryError };
  }
  return { fetchPost, importPost };
}
