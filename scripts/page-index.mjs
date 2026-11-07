import GithubSlugger from 'github-slugger';
import { toString as nodeText } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const md = unified().use(remarkParse).use(remarkGfm);
const mdx = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);
const PAGE = /^page:([^?#\s]+)/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const attribute = (node, name) =>
  node.attributes?.find(
    (item) => item.type === 'mdxJsxAttribute' && item.name === name
  )?.value;
/** `<Date value="2026-11-07" />`, the MDX form of a date mention. */
const dateValue = (node) => {
  if (
    (node.type !== 'mdxJsxTextElement' && node.type !== 'mdxJsxFlowElement') ||
    node.name !== 'Date'
  )
    return null;
  const value = attribute(node, 'value');
  return typeof value === 'string' && DAY.test(value) ? value : null;
};
const plain = (node) => nodeText(node).replace(/\s+/g, ' ').trim();

/**
 * Facts the app needs across pages, read from one page's Markdown/MDX:
 * page links, headings (with the slugs the Blog uses), GFM tasks with an
 * optional due date, and date mentions. Code, comments and expressions are
 * not parsed as these nodes, so they never count. `parsed` is false when the
 * source is not valid MDX/Markdown; the other fields are then empty.
 */
export function extractPage(markdown, format = 'mdx') {
  let tree;
  try {
    tree = (format === 'md' ? md : mdx).parse(markdown);
  } catch {
    return { parsed: false, links: [], headings: [], tasks: [], dates: [] };
  }
  const links = new Set();
  const headings = [];
  const tasks = [];
  const dates = new Set();
  const definitions = new Map();
  const references = [];
  const slugger = new GithubSlugger();
  const walk = (node, task) => {
    if (node.type === 'link') {
      const match = PAGE.exec(node.url ?? '');
      if (match) links.add(match[1]);
    } else if (node.type === 'definition') {
      const match = PAGE.exec(node.url ?? '');
      if (match) definitions.set(node.identifier, match[1]);
    } else if (node.type === 'linkReference') references.push(node.identifier);
    else if (node.type === 'heading') {
      const text = plain(node);
      headings.push({ depth: node.depth, text, slug: slugger.slug(text) });
    }
    const date = dateValue(node);
    if (date) {
      dates.add(date);
      if (task && !task.due) task.due = date;
    }
    let current = task;
    if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      // Only the item's own paragraph is its text; nested lists are tasks too.
      const own = node.children.filter((child) => child.type !== 'list');
      current = {
        checked: node.checked,
        text: own.map(plain).join(' ').trim(),
        line: node.position?.start.line ?? 0,
        due: '',
      };
      tasks.push(current);
      for (const child of own) walk(child, current);
      for (const child of node.children)
        if (child.type === 'list') walk(child, undefined);
      return;
    }
    for (const child of node.children ?? []) walk(child, current);
  };
  walk(tree, undefined);
  for (const identifier of references) {
    const target = definitions.get(identifier);
    if (target) links.add(target);
  }
  return {
    parsed: true,
    links: [...links],
    headings,
    tasks,
    dates: [...dates].sort(),
  };
}

/**
 * Derived, disposable index over the page list. Entries are keyed by page
 * revision, so only changed pages are parsed again; nothing here is written
 * to disk or treated as a source.
 */
export function createPageIndex({ list }) {
  const cache = new Map();
  async function entries() {
    const pages = await list();
    const live = new Set();
    const result = pages.map((page) => {
      live.add(page.id);
      let cached = cache.get(page.id);
      if (cached?.revision !== page.revision) {
        cached = {
          revision: page.revision,
          facts: extractPage(
            page.markdown,
            page.path.endsWith('.md') ? 'md' : 'mdx'
          ),
        };
        cache.set(page.id, cached);
      }
      return { page, ...cached.facts };
    });
    for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
    return result;
  }
  async function page(id) {
    const entry = (await entries()).find((item) => item.page.id === id);
    if (!entry) return null;
    const { page: _page, ...facts } = entry;
    return facts;
  }
  /** Tasks across pages, open first then by due date (undated last). */
  async function tasks({ workspaceId = '', includeDone = false } = {}) {
    const found = [];
    for (const entry of await entries()) {
      const { page } = entry;
      if (page.deletedAt || (workspaceId && page.workspaceId !== workspaceId))
        continue;
      for (const task of entry.tasks)
        if (includeDone || !task.checked)
          found.push({
            ...task,
            pageId: page.id,
            title: page.title,
            path: page.path,
            revision: page.revision,
            workspaceId: page.workspaceId,
          });
    }
    return found.sort(
      (a, b) =>
        Number(a.checked) - Number(b.checked) ||
        (a.due || '9999').localeCompare(b.due || '9999') ||
        a.title.localeCompare(b.title) ||
        a.line - b.line
    );
  }
  async function linksTo(id) {
    return (await entries())
      .filter((entry) => !entry.page.deletedAt && entry.links.includes(id))
      .map((entry) => entry.page.id);
  }
  return { entries, page, tasks, linksTo };
}
