import { randomUUID } from 'node:crypto';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { COMPONENTS } from '../src/components/cms/component-registry.ts';
import { lineDiff } from '../src/components/cms/line-diff.ts';
import { parseKnowledge } from '../src/lib/knowledge-syntax.ts';
import { localDay } from '../src/lib/local-day.mjs';
import { ContentError } from './content-errors.mjs';

/**
 * Tools that let the chat AI read the workspace's note files and, when the
 * user turned it on, edit them directly. Every write goes through the normal
 * save path (revision check, checkpoint, atomic write, live reload of open
 * editors) and is recorded so the user can undo it from the chat.
 */

export const NOTE_CHUNK = 12000;
const FILE_LIMIT = 100_000;
const NOTE_SIZE_LIMIT = 400_000;
const LIST_LIMIT = 300;
export const MAX_WRITES = 10;
const TEXT_ATTACHMENTS = new Set([
  '.md',
  '.mdx',
  '.txt',
  '.json',
  '.csv',
  '.tsv',
  '.html',
  '.svg',
  '.xml',
  '.yaml',
  '.yml',
  '.log',
]);

/** Components the AI may add; the note's own existing ones are always kept. */
export const AI_COMPONENTS = new Set([
  ...COMPONENTS.map((component) => component.name),
  'Callout',
  'Columns',
  'Column',
  'Tabs',
  'Tab',
  'TabsList',
  'TabsTrigger',
  'TabsContent',
  'Cards',
  'Card',
  'Mark',
  'CodeBlockTabs',
  'CodeBlockTab',
  'CodeBlockTabsList',
  'CodeBlockTabsTrigger',
  'ImageGrid',
  'ImageCarousel',
  'ImageGridItem',
  'Diagram',
]);
const HTML_TAGS = new Set([
  'br',
  'sub',
  'sup',
  'kbd',
  'details',
  'summary',
  'mark',
  'u',
  'del',
  's',
  'small',
  'span',
  'div',
  'img',
]);
/** Fields the AI may change with update_properties. */
const PROPERTY_FIELDS = new Set(['title', 'description', 'tags']);

function collect(tree) {
  const code = [];
  const names = [];
  const problems = [];
  const visit = (node) => {
    if (node.type === 'mdxjsEsm') code.push(`esm:${node.value}`);
    if (node.type === 'mdxFlowExpression' || node.type === 'mdxTextExpression')
      code.push(`expr:${node.value}`);
    if (
      node.type === 'mdxJsxFlowElement' ||
      node.type === 'mdxJsxTextElement'
    ) {
      names.push(node.name ?? '');
      for (const attribute of node.attributes ?? []) {
        if (attribute.type === 'mdxJsxExpressionAttribute')
          code.push(`spread:${attribute.value}`);
        else if (attribute.value && typeof attribute.value === 'object')
          code.push(`attr:${attribute.name}=${attribute.value.value}`);
        if (/^on/i.test(attribute.name ?? ''))
          problems.push(`不允許事件屬性 ${attribute.name}`);
        if (
          typeof attribute.value === 'string' &&
          /^\s*(javascript|vbscript|data:text\/html)/i.test(attribute.value)
        )
          problems.push(`不允許的連結 ${attribute.name}`);
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  return { code, names, problems };
}

const parse = (text, format) => {
  try {
    return { tree: parseKnowledge(text, format) };
  } catch (error) {
    return { error };
  }
};

/**
 * Checks MDX written by the AI. It may keep the note's existing imports,
 * expressions and components, but never add code: no new import/export, no
 * new `{…}` expression, no event handlers, and only known components.
 */
export function checkAiMdx(before, after, format = 'mdx') {
  if (after.length > NOTE_SIZE_LIMIT)
    throw new ContentError('內容過長，請分段修改', 400);
  const next = parse(after, format);
  if (next.error) {
    const where = next.error.line ? `（第 ${next.error.line} 行）` : '';
    throw new ContentError(
      `修改後的 MDX 無法解析${where}：${String(next.error.reason ?? next.error.message).slice(0, 300)}`,
      400
    );
  }
  if (format !== 'mdx') return;
  const old = parse(before ?? '', format);
  const kept = old.tree
    ? collect(old.tree)
    : { code: [], names: [], problems: [] };
  const found = collect(next.tree);
  const remaining = [...kept.code];
  for (const item of found.code) {
    const index = remaining.indexOf(item);
    if (index >= 0) {
      remaining.splice(index, 1);
      continue;
    }
    throw new ContentError(
      item.startsWith('esm:')
        ? '不能新增 import／export'
        : `不能新增程式運算式 ${item.slice(item.indexOf(':') + 1, 80)}；文字中的 { } 請寫成 \\{ \\}`,
      400
    );
  }
  for (const name of found.names) {
    if (kept.names.includes(name) || AI_COMPONENTS.has(name)) continue;
    if (HTML_TAGS.has(name)) continue;
    throw new ContentError(
      `不支援的元件或標籤 <${name || '>'}>；文字中的 < 請寫成 \\<`,
      400
    );
  }
  const newProblems = found.problems.filter(
    (problem) => !kept.problems.includes(problem)
  );
  if (newProblems.length) throw new ContentError(newProblems[0], 400);
}

/** Lines added and removed, for the change card. */
export function changeSize(before, after) {
  let added = 0;
  let removed = 0;
  for (const line of lineDiff(before, after, 2000)) {
    if (line.kind === 'added') added++;
    if (line.kind === 'removed') removed++;
  }
  return { added, removed };
}

/** Resolves a workspace-relative path inside `root`, refusing any escape. */
export async function resolveInside(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.length > 1024)
    throw new ContentError('需要檔案路徑', 400);
  const value = relative.normalize('NFC').replace(/\\/g, '/');
  const parts = value.split('/');
  if (
    path.posix.isAbsolute(value) ||
    /^[a-zA-Z]:/.test(value) ||
    parts.some((part) => !part || part === '..' || part.startsWith('.'))
  )
    throw new ContentError('路徑必須位於筆記資料夾內', 400);
  const base = await realpath(root);
  let real;
  try {
    real = await realpath(path.join(base, ...parts));
  } catch (error) {
    if (error.code === 'ENOENT') throw new ContentError('找不到這個檔案', 404);
    throw error;
  }
  if (real !== base && !real.startsWith(base + path.sep))
    throw new ContentError('路徑必須位於筆記資料夾內', 400);
  return real;
}

const definition = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: {
    name,
    description,
    parameters: { type: 'object', properties, required },
  },
});

export const FILE_TOOLS = [
  definition(
    'list_files',
    'List note files (id, title, path) in scope, or with `id` the attachment files in that note’s folder.',
    { id: { type: 'string', description: 'Note id (optional)' } }
  ),
  definition(
    'read_file',
    'Read a text attachment (e.g. .txt, .json, .csv, .html) by its path from list_files. Use read_note for notes.',
    { path: { type: 'string' } },
    ['path']
  ),
];

export const EDIT_TOOLS = [
  definition(
    'edit_note',
    'Change an existing note by exact text replacement. Read it first with read_note and pass its revision. Each old_text must appear exactly once in the note body; include enough surrounding text to make it unique.',
    {
      id: { type: 'string' },
      revision: { type: 'string' },
      edits: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            old_text: { type: 'string' },
            new_text: { type: 'string' },
          },
          required: ['old_text', 'new_text'],
        },
      },
    },
    ['id', 'revision', 'edits']
  ),
  definition(
    'write_note',
    'Replace the whole body (MDX, without frontmatter) of an existing note. Prefer edit_note for small changes.',
    {
      id: { type: 'string' },
      revision: { type: 'string' },
      markdown: { type: 'string' },
    },
    ['id', 'revision', 'markdown']
  ),
  definition(
    'create_note',
    'Create a new private note in the current workspace.',
    {
      title: { type: 'string' },
      markdown: { type: 'string', description: 'Body in MDX/Markdown' },
    },
    ['title', 'markdown']
  ),
  definition(
    'update_properties',
    'Change a note’s title, description or tags. Other fields cannot be changed.',
    {
      id: { type: 'string' },
      revision: { type: 'string' },
      title: { type: 'string' },
      description: { type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
    },
    ['id', 'revision']
  ),
];

/**
 * @param {object} options
 * @param {string} options.root   The notes folder (workspace/pages).
 * @param {object} options.store  Content store (list/read).
 * @param {(payload: object) => Promise<object>} options.save  Normal save.
 * @param {(page: object) => Promise<string|null>} options.checkpoint
 *   Forced checkpoint of the current text; returns its version id.
 * @param {{ writing?: Function, done?: Function }} [options.activity]
 *   Told which page an answer is changing, and when the answer ends.
 */
export function createNoteTools({
  root,
  store,
  save,
  checkpoint,
  activity = {},
}) {
  const format = (page) => (page.path.endsWith('.md') ? 'md' : 'mdx');
  const find = (context, id) =>
    context.pages.find((page) => page.id === String(id ?? ''));
  const attachmentFolder = (page) => page.path.replace(/\.mdx?$/, '');

  async function listFiles(context, args) {
    if (!args.id)
      return {
        notes: context.pages.slice(0, LIST_LIMIT).map((page) => ({
          id: page.id,
          title: page.title,
          path: page.path,
          workspace: page.workspaceId,
        })),
        truncated: context.pages.length > LIST_LIMIT,
      };
    const page = find(context, args.id);
    if (!page) return { error: '找不到這篇筆記，或不在範圍內' };
    let folder;
    try {
      folder = await resolveInside(root, attachmentFolder(page));
    } catch {
      return { files: [] };
    }
    const files = [];
    const walk = async (dir, prefix) => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || files.length >= LIST_LIMIT) continue;
        const relative = `${prefix}/${entry.name}`;
        if (entry.isDirectory())
          await walk(path.join(dir, entry.name), relative);
        else if (entry.isFile())
          files.push({
            path: relative,
            size: (await stat(path.join(dir, entry.name))).size,
            readable: TEXT_ATTACHMENTS.has(
              path.extname(entry.name).toLowerCase()
            ),
          });
      }
    };
    await walk(folder, attachmentFolder(page));
    return { files };
  }

  async function readAttachment(context, args) {
    const value = String(args.path ?? '');
    const owner = context.pages.find((page) =>
      value.startsWith(`${attachmentFolder(page)}/`)
    );
    if (!owner)
      return { error: '只能讀取範圍內筆記的附件；筆記請用 read_note' };
    if (!TEXT_ATTACHMENTS.has(path.extname(value).toLowerCase()))
      return { error: '只能讀取文字檔附件' };
    const file = await resolveInside(root, value);
    const text = await readFile(file, 'utf8');
    return {
      path: value,
      text: text.slice(0, FILE_LIMIT),
      truncated: text.length > FILE_LIMIT,
    };
  }

  /** Latest copy from disk, so edits never apply to a stale list. */
  async function current(context, args) {
    const listed = find(context, args.id);
    if (!listed) return { error: '找不到這篇筆記，或不在範圍內' };
    const page = await store.read(listed.path);
    if (page.id !== listed.id || page.frontmatter?.deletedAt)
      return { error: '這篇筆記已移動或刪除，請重新搜尋' };
    if (page.frontmatter?.locked)
      return { error: '這篇筆記已鎖定，不能修改；請告訴使用者先解除鎖定' };
    if (String(args.revision ?? '') !== page.revision)
      return {
        error: 'revision_mismatch',
        message: '筆記在你讀取後已變更；請重新 read_note 後再修改',
        revision: page.revision,
      };
    return { page };
  }

  async function write(context, page, payload, change) {
    if (context.changes.length >= MAX_WRITES)
      return { error: `一次回答最多修改 ${MAX_WRITES} 次` };
    if (page) activity.writing?.(context.turnId, page.id);
    const before = page ? await checkpoint(page) : null;
    const saved = await save(payload);
    if (!page) activity.writing?.(context.turnId, saved.id);
    const record = {
      id: randomUUID(),
      kind: change.kind,
      pageId: saved.id,
      title: saved.title || String(saved.frontmatter?.title ?? ''),
      path: saved.path,
      before,
      revision: saved.revision,
      ...(change.fields ? { fields: change.fields } : {}),
      ...changeSize(page?.markdown ?? '', saved.markdown ?? ''),
      status: 'applied',
    };
    context.changes.push(record);
    context.sources.add(saved.id);
    const listed = context.pages.findIndex((item) => item.id === saved.id);
    if (listed >= 0) context.pages[listed] = saved;
    else context.pages.push(saved);
    return {
      ok: true,
      id: saved.id,
      path: saved.path,
      revision: saved.revision,
    };
  }

  async function run(name, args, context) {
    if (name === 'list_files') return listFiles(context, args);
    if (name === 'read_file') return readAttachment(context, args);
    if (!context.allowEdits)
      return { error: '目前只允許提出建議，不能直接修改' };
    if (name === 'create_note') {
      const title = String(args.title ?? '')
        .trim()
        .slice(0, 200);
      const markdown = String(args.markdown ?? '');
      if (!title) return { error: '需要標題' };
      checkAiMdx('', markdown);
      return write(
        context,
        null,
        {
          requestId: randomUUID(),
          frontmatter: {
            title,
            workspaceId: context.scope || 'personal',
            date: localDay(),
            published: false,
          },
          markdown: `${markdown.trim()}\n`,
        },
        { kind: 'create' }
      );
    }
    const found = await current(context, args);
    if (!found.page) return found;
    const { page } = found;
    if (name === 'edit_note' || name === 'write_note') {
      let markdown;
      if (name === 'write_note') markdown = String(args.markdown ?? '');
      else {
        if (!Array.isArray(args.edits) || !args.edits.length)
          return { error: '需要 edits' };
        markdown = page.markdown;
        for (const [index, edit] of args.edits.entries()) {
          const oldText = String(edit?.old_text ?? '');
          const newText = String(edit?.new_text ?? '');
          if (!oldText) return { error: `第 ${index + 1} 個 old_text 是空的` };
          const first = markdown.indexOf(oldText);
          if (first < 0)
            return {
              error: `第 ${index + 1} 個 old_text 不在筆記中；請重新 read_note 後照原文複製`,
            };
          if (markdown.indexOf(oldText, first + 1) >= 0)
            return {
              error: `第 ${index + 1} 個 old_text 出現多次；請包含更多前後文`,
            };
          markdown =
            markdown.slice(0, first) +
            newText +
            markdown.slice(first + oldText.length);
        }
      }
      if (markdown === page.markdown) return { error: '內容沒有變更' };
      checkAiMdx(page.markdown, markdown, format(page));
      return write(
        context,
        page,
        {
          requestId: randomUUID(),
          path: page.path,
          revision: page.revision,
          frontmatter: {},
          markdown,
        },
        { kind: 'edit' }
      );
    }
    if (name === 'update_properties') {
      const frontmatter = {};
      for (const [key, value] of Object.entries(args)) {
        if (key === 'id' || key === 'revision') continue;
        if (!PROPERTY_FIELDS.has(key)) return { error: `不能修改欄位 ${key}` };
        if (key === 'tags') {
          if (
            !Array.isArray(value) ||
            value.some((tag) => typeof tag !== 'string')
          )
            return { error: 'tags 必須是字串陣列' };
          frontmatter.tags = value
            .map((tag) => tag.trim())
            .filter(Boolean)
            .slice(0, 50);
        } else if (typeof value === 'string')
          frontmatter[key] = value.trim().slice(0, 2000);
        else return { error: `${key} 必須是字串` };
      }
      if (frontmatter.title === '') return { error: '標題不能是空的' };
      const fields = Object.keys(frontmatter);
      if (!fields.length) return { error: '沒有要修改的欄位' };
      return write(
        context,
        page,
        {
          requestId: randomUUID(),
          path: page.path,
          revision: page.revision,
          frontmatter,
          markdown: page.markdown,
        },
        { kind: 'properties', fields }
      );
    }
    return { error: `未知工具 ${name}` };
  }

  /** The answer ended: open editors stop showing the AI as active. */
  function finish(context) {
    if (context.changes.length || context.allowEdits)
      return activity.done?.(context.turnId, context.changes);
  }

  return { run, finish };
}
