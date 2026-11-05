import { aiTextToMdx } from './ai-text';
export type XPostSnapshot = {
  author: string;
  handle: string;
  timestamp: string;
  sourceUrl: string;
  text: string;
  fetchedAt: string;
};
export function normalizeXPostUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048)
    throw new Error('請提供 X／Twitter 貼文網址');
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('貼文網址無效');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    ![
      'x.com',
      'www.x.com',
      'twitter.com',
      'www.twitter.com',
      'mobile.twitter.com',
    ].includes(url.hostname)
  )
    throw new Error('只支援 https 的 x.com／twitter.com 貼文網址');
  const match =
    /^\/(?:([a-zA-Z0-9_]{1,15})\/status|i\/(?:web\/)?status)\/(\d{1,25})(?:\/(?:photo|video)\/\d+)?\/?$/.exec(
      url.pathname
    );
  if (!match)
    throw new Error(
      '請提供包含 /status/ 的單篇貼文網址，暫不支援個人頁或 X 文章'
    );
  return {
    id: match[2],
    handle: match[1] || '',
    url: `https://x.com/${match[1] || 'i/web'}/status/${match[2]}`,
  };
}
export function validateXPost(value: unknown): XPostSnapshot {
  const post = value as XPostSnapshot;
  if (!post || typeof post !== 'object') throw new Error('貼文資料無效');
  const sizes = {
    author: 200,
    handle: 30,
    timestamp: 100,
    sourceUrl: 2048,
    text: 50000,
    fetchedAt: 100,
  };
  for (const [key, max] of Object.entries(sizes))
    if (
      typeof post[key as keyof XPostSnapshot] !== 'string' ||
      post[key as keyof XPostSnapshot].length > max
    )
      throw new Error('貼文欄位格式無效');
  if (
    !post.author.trim() ||
    !post.text.trim() ||
    !/^@[a-zA-Z0-9_]{1,15}$/.test(post.handle)
  )
    throw new Error('貼文缺少作者或原文');
  const url = normalizeXPostUrl(post.sourceUrl).url;
  if (!Number.isFinite(Date.parse(post.fetchedAt)))
    throw new Error('貼文抓取時間無效');
  return {
    author: post.author,
    handle: post.handle,
    timestamp: post.timestamp,
    sourceUrl: url,
    text: post.text,
    fetchedAt: post.fetchedAt,
  };
}
const quote = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;');
export function writeXPostCard(value: XPostSnapshot) {
  const post = validateXPost(value);
  return `<XPostCard author="${quote(post.author)}" handle="${quote(post.handle)}" timestamp="${quote(post.timestamp)}" sourceUrl="${quote(post.sourceUrl)}" fetchedAt="${quote(post.fetchedAt)}">\n\n${aiTextToMdx(post.text)}\n\n</XPostCard>`;
}
export function readXPostCard(node: any): XPostSnapshot | undefined {
  if (node.type !== 'mdxJsxFlowElement' || node.name !== 'XPostCard') return;
  const props: Record<string, string> = {};
  for (const attribute of node.attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      !['author', 'handle', 'timestamp', 'sourceUrl', 'fetchedAt'].includes(
        attribute.name
      ) ||
      typeof attribute.value !== 'string'
    )
      throw new Error('Preserve dynamic X post props');
    props[attribute.name] = attribute.value;
  }
  const plain = (child: any): string =>
    child.type === 'text' || child.type === 'inlineCode'
      ? child.value
      : child.type === 'break'
        ? '\n'
        : ['paragraph', 'strong', 'emphasis', 'delete', 'link'].includes(
              child.type
            )
          ? child.children.map(plain).join('')
          : (() => {
              throw new Error('Preserve complex X post body');
            })();
  const text = node.children.map((child: any) => plain(child)).join('\n\n');
  return validateXPost({ ...props, text });
}

export function findXPostUrl(text: string): string {
  for (const match of text.matchAll(/https:\/\/[^\s<>"')]+/g)) {
    try {
      return normalizeXPostUrl(match[0].replace(/[.,;!]+$/, '')).url;
    } catch {
      /* Other document links are unrelated. */
    }
  }
  return '';
}
