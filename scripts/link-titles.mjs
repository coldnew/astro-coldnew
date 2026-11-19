// @ts-check
import { toString as nodeText } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const md = unified().use(remarkParse).use(remarkGfm);
const mdx = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);

/**
 * Link text as Markdown source: brackets and backslashes are escaped.
 *
 * @param {string} text
 */
export function escapeLinkText(text) {
  return text
    .replace(/[\\[\]]/g, (char) => `\\${char}`)
    .replace(/\s*\n\s*/g, ' ');
}

/**
 * Follows a page rename in `markdown`: `[old](page:ID)` becomes `[new](page:ID)`.
 * Only plain links whose text is exactly the old title change, so custom link
 * text and formatted text are kept. Returns null when nothing changes or the
 * source cannot be parsed.
 *
 * @param {string} markdown
 * @param {string} format `md` or `mdx`
 * @param {string} pageId
 * @param {string} oldTitle
 * @param {string} newTitle
 * @returns {string | null}
 */
export function retitleLinks(markdown, format, pageId, oldTitle, newTitle) {
  if (
    !markdown.includes(`page:${pageId}`) ||
    oldTitle === newTitle ||
    !newTitle
  )
    return null;
  let tree;
  try {
    tree = (format === 'md' ? md : mdx).parse(markdown);
  } catch {
    return null;
  }
  /** @type {{ start: number, end: number }[]} */
  const spans = [];
  /** @param {any} node an mdast node */
  const walk = (node) => {
    if (
      node.type === 'link' &&
      node.url === `page:${pageId}` &&
      node.position &&
      node.children.length === 1 &&
      node.children[0].type === 'text' &&
      nodeText(node) === oldTitle
    ) {
      const start = node.position.start.offset;
      const raw = markdown.slice(start, node.position.end.offset);
      const close = raw.lastIndexOf('](');
      if (raw.startsWith('[') && close > 0)
        spans.push({ start: start + 1, end: start + close });
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  if (!spans.length) return null;
  let next = markdown;
  for (const span of spans.sort((a, b) => b.start - a.start))
    next =
      next.slice(0, span.start) +
      escapeLinkText(newTitle) +
      next.slice(span.end);
  return next;
}
