import { parseKnowledge } from '../../lib/knowledge-syntax';
import {
  X_POST_ALIGNMENTS,
  X_POST_WIDTHS,
  type XPostLayout,
} from '../x-post-layout';
import { postLinks, type XPostLink } from '../x-post-links';
import { aiTextToMdx } from './ai-text';
export type XPostSnapshot = XPostLayout & {
  avatar?: string;
  links?: XPostLink[];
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
      typeof post[key as keyof typeof sizes] !== 'string' ||
      post[key as keyof typeof sizes].length > max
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
  if (
    post.avatar !== undefined &&
    (typeof post.avatar !== 'string' ||
      !/^\/blog\/_twitter\/[a-f0-9]{64}\.webp$/.test(post.avatar))
  )
    throw new Error('貼文頭像必須是已下載的附件');
  if (
    post.links !== undefined &&
    (!Array.isArray(post.links) || post.links.length > 1000)
  )
    throw new Error('貼文連結格式無效');
  if (post.align !== undefined && !X_POST_ALIGNMENTS.includes(post.align))
    throw new Error('貼文對齊格式無效');
  if (post.width !== undefined && !X_POST_WIDTHS.includes(post.width))
    throw new Error('貼文寬度格式無效');
  return {
    ...(post.align ? { align: post.align } : {}),
    ...(post.width ? { width: post.width } : {}),
    ...(post.avatar ? { avatar: post.avatar } : {}),
    ...(post.links ? { links: postLinks(post.text, post.links) } : {}),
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
  let cursor = 0,
    body = '';
  for (const link of postLinks(post.text, post.links)) {
    body +=
      aiTextToMdx(post.text.slice(cursor, link.start)) +
      `[${aiTextToMdx(post.text.slice(link.start, link.end))}](<${link.url.replace(/[<>()\\]/g, (character) => encodeURIComponent(character)).replace(/&/g, '&amp;')}>)`;
    cursor = link.end;
  }
  body += aiTextToMdx(post.text.slice(cursor));
  return `<XPostCard${post.align ? ` align="${post.align}"` : ''}${post.width ? ` width="${post.width}"` : ''}${post.avatar ? ` avatar="${quote(post.avatar)}"` : ''} author="${quote(post.author)}" handle="${quote(post.handle)}" timestamp="${quote(post.timestamp)}" sourceUrl="${quote(post.sourceUrl)}" fetchedAt="${quote(post.fetchedAt)}">\n\n${body}\n\n</XPostCard>`;
}
export function readXPostCard(node: any): XPostSnapshot | undefined {
  if (node.type !== 'mdxJsxFlowElement' || node.name !== 'XPostCard') return;
  const props: Record<string, string> = {};
  for (const attribute of node.attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      ![
        'align',
        'width',
        'avatar',
        'author',
        'handle',
        'timestamp',
        'sourceUrl',
        'fetchedAt',
      ].includes(attribute.name) ||
      typeof attribute.value !== 'string'
    )
      throw new Error('Preserve dynamic X post props');
    props[attribute.name] = attribute.value;
  }
  let text = '';
  const links: XPostLink[] = [];
  const append = (child: any) => {
    if (child.type === 'text' || child.type === 'inlineCode')
      text += child.value;
    else if (child.type === 'break') text += '\n';
    else if (
      ['paragraph', 'strong', 'emphasis', 'delete', 'link'].includes(child.type)
    ) {
      const start = text.length;
      child.children.forEach(append);
      if (child.type === 'link')
        links.push({ start, end: text.length, url: child.url });
    } else throw new Error('Preserve complex X post body');
  };
  node.children.forEach((child: any, index: number) => {
    if (index) text += '\n\n';
    append(child);
  });
  return validateXPost({ ...props, text, ...(links.length ? { links } : {}) });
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

/** Patch opening attributes only; the authored body/links/formatting stay byte-exact. */
export function setXPostLayout(source: string, patch: XPostLayout) {
  const tree = parseKnowledge(source);
  if (tree.children.length !== 1) throw new Error('貼文來源已變更');
  const node = tree.children[0] as any;
  if (!readXPostCard(node)) throw new Error('貼文來源無效');
  const changes: { start: number; end: number; value: string }[] = [];
  const added: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const allowed: readonly string[] =
      key === 'align'
        ? X_POST_ALIGNMENTS
        : key === 'width'
          ? X_POST_WIDTHS
          : [];
    if (!allowed.includes(value)) throw new Error('貼文排版格式無效');
    const attribute = node.attributes.find((item: any) => item.name === key);
    const text = `${key}="${value}"`;
    if (attribute)
      changes.push({
        start: attribute.position.start.offset,
        end: attribute.position.end.offset,
        value: text,
      });
    else added.push(text);
  }
  if (added.length) {
    const at = node.position.start.offset + '<XPostCard'.length;
    changes.push({ start: at, end: at, value: ` ${added.join(' ')}` });
  }
  let next = source;
  for (const change of changes.sort((a, b) => b.start - a.start))
    next = next.slice(0, change.start) + change.value + next.slice(change.end);
  const post = readXPostCard(parseKnowledge(next).children[0]);
  if (!post) throw new Error('貼文排版來源無效');
  return { source: next, post };
}
