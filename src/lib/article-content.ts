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
function text(node: Node): string {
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
    ? ' '
    : '';
  return (node.children ?? []).map(text).join(separator);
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
  const candidates = [
    ['AI 摘要', data.aiSummary?.trim()],
    ['手動 excerpt', data.excerpt?.trim()],
    ['文章描述', description !== 'Generated from Org-mode' ? description : ''],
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
