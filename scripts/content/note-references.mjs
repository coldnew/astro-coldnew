// @ts-check
import path from 'node:path';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const md = unified().use(remarkParse).use(remarkGfm);
const mdx = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);
/**
 * @param {unknown} value
 * @param {string} notePath
 */
export function localReference(value, notePath) {
  if (typeof value !== 'string' || /^(?:[a-z]+:|\/\/|#)/i.test(value))
    return null;
  // The pattern matches every string.
  const [, file, suffix] = /** @type {RegExpExecArray} */ (
    /^([^?#]*)([\s\S]*)$/.exec(value)
  );
  let decoded;
  try {
    decoded = decodeURIComponent(file);
  } catch {
    return null;
  }
  const target = decoded.startsWith('/blog/')
    ? decoded.slice(6)
    : decoded.startsWith('/')
      ? null
      : path.posix.normalize(
          path.posix.join(path.posix.dirname(notePath), decoded)
        );
  if (
    !target ||
    target.startsWith('../') ||
    target === '..' ||
    target.includes('\\') ||
    target.includes('\0')
  )
    return null;
  return { target, suffix };
}
/**
 * @param {string} source
 * @param {string} [format] `md` or `mdx`
 * @param {(value: string) => unknown} [rewrite] a replacement URL, or anything else to keep it
 */
export function noteReferences(
  source,
  format = 'mdx',
  rewrite = (value) => value
) {
  /** @type {string[]} */
  const references = [],
    /** @type {{ start: number, end: number, value: string }[]} */
    patches = [];
  /**
   * @param {string} value
   * @param {number} start
   * @param {number} end
   * @param {string} [quote]
   */
  const replace = (value, start, end, quote, list = false) => {
    references.push(...(list ? (value.match(/\S+/g) ?? []) : [value]));
    const next = list
      ? value.replace(/\S+/g, (url) => {
          const replacement = rewrite(url);
          return typeof replacement === 'string' ? replacement : url;
        })
      : rewrite(value);
    if (next === value || typeof next !== 'string') return;
    const escaped = quote
      ? next
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(new RegExp(quote, 'g'), quote === '"' ? '&quot;' : '&#39;')
      : next;
    patches.push({ start, end, value: escaped });
  };
  /** @param {any} node an mdast node */
  const walk = (node) => {
    if (
      ['image', 'link', 'definition'].includes(node.type) &&
      typeof node.url === 'string' &&
      !node.position
    )
      // GFM autolink literals are created after parsing and have no source
      // span; they are bare text, so there is nothing to rewrite in place.
      references.push(node.url);
    else if (
      ['image', 'link', 'definition'].includes(node.type) &&
      typeof node.url === 'string'
    ) {
      const start = node.position.start.offset,
        raw = source.slice(start, node.position.end.offset);
      let cursor =
        node.type === 'definition'
          ? raw.indexOf(']:') + 2
          : raw.lastIndexOf('](') + 2;
      if (cursor >= 2) {
        while (/\s/.test(raw[cursor] || '') && cursor < raw.length) cursor++;
        let end = cursor;
        if (raw[cursor] === '<') {
          cursor++;
          end = raw.indexOf('>', cursor);
        } else {
          let depth = 0;
          while (end < raw.length) {
            const char = raw[end];
            if (char === '\\') {
              end += 2;
              continue;
            }
            if (char === '(') depth++;
            if (char === ')') {
              if (depth === 0) break;
              depth--;
            }
            if (/\s/.test(char) && depth === 0) break;
            end++;
          }
        }
        if (end >= cursor) replace(node.url, start + cursor, start + end);
      } else references.push(node.url);
    }
    for (const attribute of node.attributes || [])
      if (
        [
          'src',
          'href',
          'poster',
          'avatar',
          'video',
          'image',
          'darkImage',
          'photos',
        ].includes(attribute.name) &&
        typeof attribute.value === 'string' &&
        attribute.position
      ) {
        const start = attribute.position.start.offset,
          raw = source.slice(start, attribute.position.end.offset),
          match = /=\s*(["'])/.exec(raw);
        if (match) {
          const at = match.index + match[0].length;
          replace(
            attribute.value,
            start + at,
            start + raw.length - 1,
            match[1],
            attribute.name === 'photos'
          );
        }
      }
    for (const child of node.children || []) walk(child);
  };
  walk((format === 'md' ? md : mdx).parse(source));
  let markdown = source;
  for (const patch of patches.sort((a, b) => b.start - a.start))
    markdown =
      markdown.slice(0, patch.start) + patch.value + markdown.slice(patch.end);
  return { references, markdown };
}
