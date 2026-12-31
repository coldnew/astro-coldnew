import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { isExcerptBoundary } from './excerpt-boundary';

type Node = {
  type: string;
  value?: string;
  children?: Node[];
  position?: { start: { offset?: number } };
};
const parser = unified().use(remarkParse).use(remarkMdx);
// Snippets skip GFM tables, so only they need the GFM syntax.
const snippetParser = unified().use(remarkParse).use(remarkMdx).use(remarkGfm);
const markdownParser = unified().use(remarkParse);

/** The first top-level marker wins; examples inside code or JSX are not markers. */
export function excerptBeforeBoundary(source: string): string | undefined {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  let tree: Node;
  try {
    tree = parser.parse(body) as Node;
  } catch {
    // Legacy Markdown HTML comments are intentionally invalid MDX.
    tree = markdownParser.parse(body) as Node;
  }
  const marker = tree.children?.find(isExcerptBoundary);
  const offset = marker?.position?.start.offset;
  return offset === undefined ? undefined : body.slice(0, offset).trim();
}
const NO_SKIP: ReadonlySet<string> = new Set();
function text(
  node: Node,
  skip: ReadonlySet<string> = NO_SKIP,
  block = ' '
): string {
  if (skip.has(node.type)) return '';
  if (
    [
      'code',
      'image',
      'html',
      'mdxjsEsm',
      'mdxFlowExpression',
      'mdxTextExpression',
    ].includes(node.type)
  )
    return '';
  if (node.type === 'text' || node.type === 'inlineCode')
    return node.value ?? '';
  const separator = ['root', 'list', 'listItem', 'blockquote'].includes(
    node.type
  )
    ? block
    : '';
  return (node.children ?? [])
    .map((child) => text(child, skip, block))
    .join(separator);
}
export function plainText(source: string): string {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  // Preserve unsupported input rather than executing JSX or expressions.
  try {
    return text(parser.parse(body) as Node)
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return body.replace(/\s+/g, ' ').trim();
  }
}
/** The label every published AI summary carries. */
export const AI_SUMMARY = 'AI 摘要';

export type ArticleData = {
  aiSummary?: string;
  excerpt?: string;
  description?: string;
  date?: Date | string;
  updatedDate?: Date | string;
  updated?: Date | string;
};
export function articleSummaryDetails(
  data: ArticleData,
  body = '',
  limit = 300
) {
  const description = data.description?.trim();
  // The author's own summary wins; an accepted AI summary only fills in for
  // one, ahead of the automatic cut. Published AI text is always labeled.
  const candidates = [
    ['手動 excerpt', data.excerpt?.trim()],
    ['文章描述', description !== 'Generated from Org-mode' ? description : ''],
    [AI_SUMMARY, data.aiSummary?.trim()],
  ] as const;
  const selected = candidates.find(([, value]) => Boolean(value));
  const boundary = selected ? undefined : excerptBeforeBoundary(body);
  const [source, value] =
    selected ??
    (boundary !== undefined ? ['摘要分界', boundary] : ['正文', body]);
  const result = plainText(value ?? '');
  return {
    source,
    text:
      Array.from(result).length > limit
        ? `${Array.from(result).slice(0, limit).join('')}…`
        : result,
  };
}
export function articleSummary(
  data: ArticleData,
  body = '',
  limit = 300
): string {
  return articleSummaryDetails(data, body, limit).text;
}
export function articleDates(data: ArticleData) {
  const iso = (value?: Date | string) => {
    const date = value ? new Date(value) : undefined;
    return date && Number.isFinite(date.getTime())
      ? date.toISOString()
      : undefined;
  };
  const published = iso(data.date);
  const modified = iso(data.updatedDate ?? data.updated);
  return {
    published,
    modified:
      modified && (!published || modified > published) ? modified : undefined,
  };
}

// Headings and tables read as noise in a search snippet.
const SNIPPET_SKIP: ReadonlySet<string> = new Set(['heading', 'table']);
const BLOCK = '\u241e';
const CJK = String.raw`\p{Script=Han}\p{Script=Bopomofo}，。、！？：；「」『』（）《》〈〉…—`;
const CJK_GAP = new RegExp(`(?<=[${CJK}])\\s+(?=[${CJK}])`, 'gu');
const HAN_END = /[\p{Script=Han}\p{Script=Bopomofo}]$/u;
const HAN_START = /^[\p{Script=Han}\p{Script=Bopomofo}]/u;
const CJK_START = new RegExp(`^[${CJK}]`, 'u');
const FULL_WIDTH_END = /[，。、！？：；」』）》〉…—]$/u;

/**
 * Plain text for a search snippet. Line breaks inside a Chinese paragraph
 * disappear; a paragraph that ends without punctuation gets a comma so the
 * next one does not run into it.
 */
export function snippetText(source: string): string {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  let tree: Node;
  try {
    tree = snippetParser.parse(body) as Node;
  } catch {
    tree = markdownParser.parse(body) as Node;
  }
  const blocks = text(tree, SNIPPET_SKIP, BLOCK)
    .split(BLOCK)
    .map((part) => part.replace(/\s+/g, ' ').trim().replace(CJK_GAP, ''))
    .filter(Boolean);
  return blocks.reduce((joined, part) => {
    if (!joined) return part;
    // Full-width punctuation needs no space; a bare Chinese line gets a comma.
    if (FULL_WIDTH_END.test(joined)) return `${joined}${part}`;
    if (HAN_END.test(joined) && HAN_START.test(part))
      return `${joined}，${part}`;
    return `${joined}${CJK_START.test(part) ? '' : ' '}${part}`;
  }, '');
}

/** Shortens text at a sentence, then clause, boundary near `limit`. */
export function clipSnippet(value: string, limit: number): string {
  const chars = Array.from(value.trim());
  if (chars.length <= limit) return chars.join('');
  const head = chars.slice(0, limit);
  const floor = Math.floor(limit * 0.5);
  for (const stops of [/[。！？!?]/, /[，、；;,：:]/]) {
    for (let index = head.length - 1; index >= floor; index -= 1)
      if (stops.test(head[index] ?? ''))
        return /[。！？!?]/.test(head[index] ?? '')
          ? head.slice(0, index + 1).join('')
          : `${head.slice(0, index).join('')}…`;
  }
  return `${head.join('').trimEnd()}…`;
}

/**
 * Meta description for search results: the same source as the article
 * summary, without headings or tables, cut near `limit` characters.
 */
export function metaDescription(
  data: ArticleData,
  body = '',
  limit = 110
): string {
  const { source } = articleSummaryDetails(
    data,
    body,
    Number.POSITIVE_INFINITY
  );
  const raw =
    source === '正文'
      ? snippetText(body)
      : source === '摘要分界'
        ? snippetText(excerptBeforeBoundary(body) ?? '')
        : articleSummaryDetails(data, body, Number.POSITIVE_INFINITY).text;
  // Written descriptions are kept as the author chose them.
  return clipSnippet(
    source === '正文' || source === '摘要分界'
      ? withBodyContext(raw, body)
      : `${source === AI_SUMMARY ? `${AI_SUMMARY}：` : ''}${raw.replace(CJK_GAP, '')}`,
    limit
  );
}

/** Descriptions shorter than this read as thin to search engines. */
const MIN_DESCRIPTION = 60;

/**
 * An automatic teaser too short to describe the article continues with the
 * body, so the snippet still says what the article is about.
 */
function withBodyContext(raw: string, body: string): string {
  const text = raw.replace(CJK_GAP, '').trim();
  if ([...text].length >= MIN_DESCRIPTION) return text;
  const full = snippetText(body).replace(CJK_GAP, '').trim();
  if (!full) return text;
  if (full.startsWith(text)) return full;
  const rest = full.includes(text)
    ? full.slice(full.indexOf(text) + text.length)
    : full;
  const joiner = /[。！？!?.]$/.test(text) || !text ? '' : '。';
  return `${text}${joiner}${rest.trimStart()}`;
}
