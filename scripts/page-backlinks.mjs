// @ts-check
/** @import { PageSummary } from './note-types' */
import { toString as nodeText } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const md = unified().use(remarkParse).use(remarkGfm);
const mdx = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);
// Innermost readable unit that explains why a page is linked.
const CONTEXT = new Set(['paragraph', 'heading', 'tableCell']);
const PAGE = /^page:([^?#\s]+)(?:#[^\s]*)?$/;

/**
 * @typedef {{ target: string, text: string, context: string, offset: number }} PageMention
 * @typedef {Map<string, { revision: string, mentions: PageMention[] | null }>} BacklinkCache
 */

/**
 * `page:` links found by the Markdown/MDX parser, with the sentence around them.
 * Code, comments and expressions are not link nodes, so they never count.
 * Returns null when the source cannot be parsed; callers must not guess.
 *
 * @param {string} markdown
 * @param {string} [format] `md` or `mdx`
 * @returns {PageMention[] | null}
 */
export function pageMentions(markdown, format = 'mdx') {
  let tree;
  try {
    tree = (format === 'md' ? md : mdx).parse(markdown);
  } catch {
    return null;
  }
  /** @type {Map<string, string>} */
  const definitions = new Map();
  /** @type {{ node: any, context: any }[]} */
  const found = [];
  /**
   * @param {any} node an mdast node
   * @param {any} context the enclosing paragraph, heading or table cell
   */
  const walk = (node, context) => {
    const here = CONTEXT.has(node.type) ? node : context;
    if (node.type === 'definition') {
      const match = PAGE.exec(node.url ?? '');
      if (match) definitions.set(node.identifier, match[1]);
    } else if (node.type === 'link' || node.type === 'linkReference') {
      found.push({ node, context: here });
    }
    for (const child of node.children ?? []) walk(child, here);
  };
  walk(tree, undefined);
  /** @type {PageMention[]} */
  const mentions = [];
  for (const { node, context } of found) {
    const target =
      node.type === 'link'
        ? PAGE.exec(node.url ?? '')?.[1]
        : definitions.get(node.identifier);
    if (!target) continue;
    mentions.push({
      target,
      text: nodeText(node),
      context: (context ? nodeText(context) : nodeText(node))
        .replace(/\s+/g, ' ')
        .trim(),
      offset: node.position?.start.offset ?? 0,
    });
  }
  return mentions;
}

/**
 * Shortens long paragraphs around the link text.
 *
 * @param {string} context
 * @param {string} text
 */
export function excerpt(context, text, max = 160) {
  if (context.length <= max) return context;
  const index = Math.max(0, context.indexOf(text));
  const start = Math.max(0, Math.min(index - 50, context.length - max));
  const end = Math.min(context.length, start + max);
  return `${start > 0 ? '…' : ''}${context.slice(start, end)}${end < context.length ? '…' : ''}`;
}

/**
 * Pages linking to `targetId`, each with the paragraphs that mention it.
 * `cache` maps page id → { revision, mentions } so unchanged pages are not reparsed.
 *
 * @param {string} targetId
 * @param {PageSummary[]} pages
 * @param {BacklinkCache} [cache]
 */
export function backlinks(targetId, pages, cache = new Map()) {
  /** @type {{ id: string, title: string, path: string, workspaceId: string, mentions: { text: string, excerpt: string, offset: number }[] }[]} */
  const results = [];
  let unreadable = 0;
  for (const page of pages) {
    if (page.id === targetId || page.deletedAt) continue;
    let entry = cache.get(page.id);
    if (entry?.revision !== page.revision) {
      entry = {
        revision: page.revision,
        mentions: page.markdown.includes('page:')
          ? pageMentions(
              page.markdown,
              page.path.endsWith('.md') ? 'md' : 'mdx'
            )
          : [],
      };
      cache.set(page.id, entry);
    }
    if (entry.mentions === null) {
      if (page.markdown.includes(`page:${targetId}`)) unreadable++;
      continue;
    }
    const mentions = entry.mentions
      .filter((mention) => mention.target === targetId)
      .map((mention) => ({
        text: mention.text,
        excerpt: excerpt(mention.context, mention.text),
        offset: mention.offset,
      }));
    if (mentions.length)
      results.push({
        id: page.id,
        title: page.title,
        path: page.path,
        workspaceId: page.workspaceId,
        mentions,
      });
  }
  results.sort((a, b) => a.title.localeCompare(b.title));
  return { backlinks: results, unreadable };
}
