// @ts-check
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { ContentError } from './content-errors.mjs';

const md = unified().use(remarkParse).use(remarkGfm);
const mdx = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);
const SKIP = new Set([
  'link',
  'linkReference',
  'inlineCode',
  'code',
  'html',
  'definition',
  'mdxJsxTextElement',
  'mdxJsxFlowElement',
  'mdxTextExpression',
  'mdxFlowExpression',
  'mdxjsEsm',
  'image',
]);
const WORD = /[\p{L}\p{N}_]/u;
const LATIN = /^[\p{Script=Latin}\p{N}_ -]+$/u;

/**
 * Places in `markdown` where `title` appears as plain text: inside text
 * nodes (not links, code, JSX or expressions), where the source slice is
 * exactly the text (no escapes inside), and, for Latin titles, as whole
 * words. Returns source offsets.
 *
 * @param {string} markdown
 * @param {string} title
 * @param {string} [format] `md` or `mdx`
 */
export function findTitleMentions(markdown, title, format = 'mdx') {
  const needle = title.trim();
  if (needle.length < 2) return [];
  let tree;
  try {
    tree = (format === 'md' ? md : mdx).parse(markdown);
  } catch {
    return [];
  }
  /** @type {{ offset: number, text: string }[]} */
  const found = [];
  const lower = needle.toLowerCase();
  const latin = LATIN.test(needle);
  /** @param {any} node an mdast node */
  const walk = (node) => {
    if (SKIP.has(node.type)) return;
    if (node.type === 'text' && node.position) {
      const start = node.position.start.offset;
      const source = markdown.slice(start, node.position.end.offset);
      if (source !== node.value) return; // escapes or entities: leave alone
      let index = source.toLowerCase().indexOf(lower);
      while (index >= 0) {
        const before = source[index - 1] ?? '';
        const after = source[index + needle.length] ?? '';
        if (!latin || (!WORD.test(before) && !WORD.test(after)))
          found.push({
            offset: start + index,
            text: source.slice(index, index + needle.length),
          });
        index = source.toLowerCase().indexOf(lower, index + needle.length);
      }
      return;
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  return found;
}

/**
 * Turns the mention at `offset` into `[text](page:id)`, if it is still there.
 *
 * @param {string} markdown
 * @param {number} offset
 * @param {string} text
 * @param {string} pageId
 * @param {string} [format]
 */
export function linkMention(markdown, offset, text, pageId, format = 'mdx') {
  const still = findTitleMentions(markdown, text, format).some(
    (mention) => mention.offset === offset && mention.text === text
  );
  if (!still) throw new ContentError('這段文字已變更，請重新整理', 409);
  return `${markdown.slice(0, offset)}[${text}](page:${pageId})${markdown.slice(offset + text.length)}`;
}
