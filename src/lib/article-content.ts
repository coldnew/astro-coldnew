import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

type Node = { type: string; value?: string; children?: Node[] };
const parser = unified().use(remarkParse).use(remarkMdx);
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
  excerpt?: string;
  description?: string;
  date?: Date | string;
  updatedDate?: Date | string;
  updated?: Date | string;
};
export function articleSummary(
  data: ArticleData,
  body = '',
  limit = 300
): string {
  const description = data.description?.trim();
  const source =
    data.excerpt?.trim() ||
    (description !== 'Generated from Org-mode' ? description : '') ||
    body;
  const result = plainText(source);
  return result.length > limit
    ? `${Array.from(result).slice(0, limit).join('')}…`
    : result;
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
