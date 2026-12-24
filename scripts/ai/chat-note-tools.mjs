// @ts-check
/** @import { ContentStore, NotePayload, PageSummary, StoredPage } from '../content/note-types' */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { COMPONENTS } from '../../src/components/cms/component-registry.ts';
import { lineDiff } from '../../src/components/cms/line-diff.ts';
import { parseKnowledge } from '../../src/lib/knowledge-syntax.ts';
import { localDay } from '../../src/lib/local-day.mjs';
import { ContentError } from '../content/content-errors.mjs';

/**
 * Tools that let the chat AI read the workspace's note files and, when the
 * user turned it on, edit them directly. Every write goes through the normal
 * save path (revision check, checkpoint, atomic write, live reload of open
 * editors) and is recorded so the user can undo it from the chat.
 */

/**
 * @typedef {Record<string, any>} ToolArgs Tool arguments parsed from the model's JSON; checked where used.
 * @typedef {{ ref: string, alt: string, external?: boolean }} ImageRef
 * @typedef {{
 *   id: string,
 *   kind: string,
 *   pageId: string,
 *   title: string,
 *   path: string,
 *   before: string | null,
 *   revision: string,
 *   fields?: string[],
 *   added: number,
 *   removed: number,
 *   diff?: string,
 *   status: string,
 * }} ChangeRecord One note an answer changed directly, kept so it can be undone.
 * @typedef {{ state?: string, message?: string }} CommitOutcome
 */

/**
 * State of one chat answer, shared by the chat agent and the note tools.
 *
 * @typedef {object} ToolContext
 * @property {string} turnId
 * @property {string} [scope]
 * @property {boolean} [allowEdits]
 * @property {boolean} [readOnly]
 * @property {PageSummary[]} pages The notes in scope.
 * @property {Set<string>} sources Ids of the notes the answer read or changed.
 * @property {Record<string, any>[]} proposals Pending changes, stored in the chat as JSON.
 * @property {ChangeRecord[]} changes
 * @property {Map<string, string>} [drafts] Proposed bodies by page id.
 * @property {import('../../src/lib/editor-draft.mjs').EditorDraft | null} [editorDraft]
 *   The open editor's unsaved body: proposals for that page start from it
 *   and are applied by the editor, never written to the file here.
 */

export const NOTE_CHUNK = 48000;
const FILE_LIMIT = 100_000;
const NOTE_SIZE_LIMIT = 400_000;
const LIST_LIMIT = 300;
export const MAX_WRITES = 10;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 8 * 1024 * 1024;
/** @type {Record<string, string>} */
const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const execFileAsync = promisify(execFile);

/**
 * Extracts local/colocated and HTTPS image paths referenced in MDX/Markdown content.
 *
 * @param {unknown} markdown
 * @returns {ImageRef[]}
 */
export function extractImageRefs(markdown) {
  /** @type {ImageRef[]} */
  const refs = [];
  const seen = new Set();
  /**
   * @param {unknown} raw
   * @param {unknown} [alt]
   */
  const add = (raw, alt = '') => {
    const cleaned = String(raw ?? '')
      .trim()
      .replace(/^<|>$/g, '')
      .split(/\s+"/)[0];
    if (!cleaned || /^(http:|data:|mailto:|#)/i.test(cleaned)) return;
    const external = /^https:\/\//i.test(cleaned);
    let decoded = cleaned;
    if (!external) {
      try {
        decoded = decodeURIComponent(cleaned);
      } catch {
        /* keep raw */
      }
      const ext = path.posix.extname(decoded.split('?')[0]).toLowerCase();
      if (!IMAGE_MIME[ext]) return;
    }
    if (seen.has(decoded)) return;
    seen.add(decoded);
    refs.push({
      ref: decoded,
      alt: String(alt ?? '').trim(),
      ...(external ? { external: true } : {}),
    });
  };
  const text = String(markdown ?? '');
  for (const match of text.matchAll(/!\[([^\]]*)\]\(([^)\n]+)\)/g)) {
    add(match[2], match[1]);
  }
  for (const match of text.matchAll(
    /<(?:img|ImageGridItem|ImageCarouselItem)\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
  )) {
    add(match[1]);
  }
  return refs;
}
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
  // Diagrams come from render_diagram previews, never from note edits.
  ...COMPONENTS.map((component) => component.name).filter(
    (name) => name !== 'ArchifyDiagram'
  ),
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

/** @param {any} tree an mdast root */
function collect(tree) {
  /** @type {string[]} */
  const code = [];
  /** @type {string[]} */
  const names = [];
  /** @type {string[]} */
  const problems = [];
  /** @param {any} node an mdast node */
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

/**
 * @param {string} text
 * @param {'md' | 'mdx'} format
 * @returns {{ tree?: any, error?: any }} `error` is whatever the parser threw (usually a VFileMessage).
 */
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
 *
 * @param {string | null | undefined} before
 * @param {string} after
 * @param {'md' | 'mdx'} [format]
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

/**
 * Lines added and removed, for the change card.
 *
 * @param {string} before
 * @param {string} after
 */
export function changeSize(before, after) {
  let added = 0;
  let removed = 0;
  for (const line of lineDiff(before, after, 2000)) {
    if (line.kind === 'added') added++;
    if (line.kind === 'removed') removed++;
  }
  return { added, removed };
}

/**
 * Compact line-diff preview for the chat change card.
 *
 * @param {string} before
 * @param {string} after
 */
export function changeDiff(before, after, maxLines = 40, maxChars = 3000) {
  const lines = [];
  let chars = 0;
  for (const item of lineDiff(before, after, 2000)) {
    if (item.kind === 'same') continue;
    const prefix = item.kind === 'added' ? '+ ' : '- ';
    const line = `${prefix}${item.text}`;
    if (lines.length >= maxLines || chars + line.length > maxChars) {
      lines.push('…（更多變更請開啟筆記檢視）');
      break;
    }
    lines.push(line);
    chars += line.length + 1;
  }
  return lines.join('\n');
}

/**
 * Resolves a workspace-relative path inside `root`, refusing any escape.
 *
 * @param {string} root
 * @param {unknown} relative
 */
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
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
      throw new ContentError('找不到這個檔案', 404);
    throw error;
  }
  if (real !== base && !real.startsWith(base + path.sep))
    throw new ContentError('路徑必須位於筆記資料夾內', 400);
  return real;
}

/**
 * @param {string} name
 * @param {string} description
 * @param {Record<string, unknown>} [properties]
 * @param {string[]} [required]
 */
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
  definition(
    'read_note_images',
    'Read embedded or colocated images in a note so you can visually inspect screenshots, diagrams, and photos.',
    {
      id: { type: 'string', description: 'Note id' },
      offset: {
        type: 'integer',
        description: 'Starting image index (default 0)',
      },
      limit: {
        type: 'integer',
        description: 'Max images to read in this call (default 4, max 6)',
      },
    },
    ['id']
  ),
];

export const EDIT_TOOLS = [
  definition(
    'edit_note',
    'Change an existing note by exact text replacement. Read it first with read_note and pass its revision. For one change pass old_text and new_text; for several, pass edits. Each old_text must appear exactly once in the note body; include enough surrounding text to make it unique.',
    {
      id: { type: 'string' },
      revision: { type: 'string' },
      old_text: { type: 'string' },
      new_text: { type: 'string' },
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
    ['id', 'revision']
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
 * @param {Pick<ContentStore, 'list' | 'read'>} options.store  Content store (list/read).
 * @param {(payload: NotePayload) => Promise<StoredPage>} options.save  Normal save.
 * @param {(page: StoredPage) => Promise<string|null>} options.checkpoint
 *   Forced checkpoint of the current text; returns its version id.
 * @param {(payload: NotePayload) => Promise<{ post: StoredPage, before: string | null }>} [options.saveWithCheckpoint]
 *   HTTP API save that creates the version checkpoint inside the notes service.
 * @param {{
 *   writing?: (turnId: string, pageId: string) => void,
 *   done?: (turnId: string, changes: ChangeRecord[]) => Promise<CommitOutcome | undefined | void>,
 * }} [options.activity]
 *   Told which page an answer is changing, and when the answer ends.
 */
export function createNoteTools({
  root,
  store,
  save,
  checkpoint,
  saveWithCheckpoint,
  activity = {},
}) {
  /** @param {StoredPage} page */
  const format = (page) => (page.path.endsWith('.md') ? 'md' : 'mdx');
  /**
   * @param {ToolContext} context
   * @param {unknown} id
   */
  const find = (context, id) =>
    context.pages.find((page) => page.id === String(id ?? ''));
  /** @param {StoredPage} page */
  const attachmentFolder = (page) => page.path.replace(/\.mdx?$/, '');

  /**
   * @param {ToolContext} context
   * @param {ToolArgs} args
   */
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
    /** @type {{ path: string, size: number, readable: boolean }[]} */
    const files = [];
    /**
     * @param {string} dir
     * @param {string} prefix
     */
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

  /**
   * @param {ToolContext} context
   * @param {ToolArgs} args
   */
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

  /**
   * @param {ToolContext} context
   * @param {ToolArgs} args
   */
  async function readNoteImages(context, args) {
    const listed = find(context, args.id);
    if (!listed) return { error: '找不到這篇筆記，或不在範圍內' };
    context.sources?.add(listed.id);
    const refs = extractImageRefs(listed.markdown);
    if (!refs.length)
      return { id: listed.id, title: listed.title, total: 0, images: [] };
    const offset = Math.max(0, Math.floor(Number(args.offset) || 0));
    const limit = Math.min(6, Math.max(1, Math.floor(Number(args.limit) || 4)));
    const pageDir = path.posix.dirname(listed.path);
    const slice = refs.slice(offset, offset + limit);
    const images = [];
    const skipped = [];
    let totalBytes = 0;
    for (const item of slice) {
      if (item.external) {
        images.push({
          path: item.ref,
          alt: item.alt,
          external: true,
          bytes: 0,
          dataUrl: item.ref,
        });
        continue;
      }
      const cleanRef = item.ref
        .replace(/^\/api\/workspace\/assets\//, '')
        .replace(/^\.\//, '')
        .split('?')[0];
      const candidate =
        pageDir === '.' || cleanRef.startsWith(`${pageDir}/`)
          ? cleanRef
          : path.posix.join(pageDir, cleanRef);
      const ext = path.posix.extname(candidate).toLowerCase();
      let mimeType = IMAGE_MIME[ext];
      if (!mimeType) continue;
      let file;
      try {
        file = await resolveInside(root, candidate);
      } catch {
        skipped.push({ path: item.ref, reason: 'not_found' });
        continue;
      }
      const info = await stat(file);
      let buf;
      if (info.size > MAX_IMAGE_BYTES) {
        if (process.platform === 'darwin') {
          const tmpFile = path.join(
            os.tmpdir(),
            `notes-ai-img-${randomUUID()}.jpg`
          );
          try {
            await execFileAsync('/usr/bin/sips', [
              '-s',
              'format',
              'jpeg',
              '-s',
              'formatOptions',
              '80',
              '-Z',
              '1568',
              file,
              '--out',
              tmpFile,
            ]);
            const resized = await readFile(tmpFile);
            if (resized.length <= MAX_IMAGE_BYTES) {
              buf = resized;
              mimeType = 'image/jpeg';
            }
          } catch {
            /* fall through to skipped */
          } finally {
            await rm(tmpFile, { force: true }).catch(() => {});
          }
        }
        if (!buf) {
          skipped.push({ path: item.ref, reason: 'too_large' });
          continue;
        }
      } else {
        buf = await readFile(file);
      }
      if (totalBytes + buf.length > MAX_TOTAL_IMAGE_BYTES) {
        skipped.push({ path: item.ref, reason: 'batch_budget_exceeded' });
        continue;
      }
      totalBytes += buf.length;
      images.push({
        path: item.ref,
        alt: item.alt,
        mimeType,
        bytes: buf.length,
        dataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
      });
    }
    const nextOffset = offset + slice.length;
    return {
      id: listed.id,
      title: listed.title,
      total: refs.length,
      offset,
      images,
      ...(skipped.length ? { skipped } : {}),
      ...(nextOffset < refs.length ? { nextOffset } : {}),
    };
  }

  /**
   * Latest copy from disk, so edits never apply to a stale list.
   *
   * @param {ToolContext} context
   * @param {ToolArgs} args
   */
  async function current(context, args) {
    const listed = find(context, args.id);
    if (!listed) return { error: '找不到這篇筆記，或不在範圍內' };
    const page = await store.read(listed.path);
    if (page.id !== listed.id || page.frontmatter?.deletedAt)
      return { error: '這篇筆記已移動或刪除，請重新搜尋' };
    if (page.frontmatter?.locked)
      return { error: '這篇筆記已鎖定，不能修改；請告訴使用者先解除鎖定' };
    const draft = context.editorDraft;
    if (draft && draft.pageId === page.id) {
      // The editor's unsaved body is the base; the editor checks its own
      // revision and text again before applying.
      if (String(args.revision ?? '') !== draft.revision)
        return {
          error: 'revision_mismatch',
          message: '請重新 read_note 取得編輯器目前內容後再修改',
          revision: draft.revision,
        };
      return {
        page: { ...page, markdown: draft.markdown, revision: draft.revision },
        editor: true,
      };
    }
    if (String(args.revision ?? '') !== page.revision) {
      // Changed on disk during this answer: the next read_note must see it.
      const summary = (await store.list()).find((item) => item.id === page.id);
      const listed = context.pages.findIndex((item) => item.id === page.id);
      if (summary && listed >= 0) context.pages[listed] = summary;
      return {
        error: 'revision_mismatch',
        message: '筆記在你讀取後已變更；請重新 read_note 後再修改',
        revision: page.revision,
      };
    }
    return { page, editor: false };
  }

  /**
   * @param {ToolContext} context
   * @param {StoredPage | null} page
   * @param {NotePayload} payload
   * @param {{ kind: string, fields?: string[] }} change
   */
  async function write(context, page, payload, change) {
    if (context.changes.length >= MAX_WRITES)
      return { error: `一次回答最多修改 ${MAX_WRITES} 次` };
    if (page) activity.writing?.(context.turnId, page.id);
    const before = page && !saveWithCheckpoint ? await checkpoint(page) : null;
    const response = saveWithCheckpoint
      ? await saveWithCheckpoint(payload)
      : { post: await save(payload), before };
    const saved = response.post;
    if (!page) activity.writing?.(context.turnId, saved.id);
    const diff = changeDiff(page?.markdown ?? '', saved.markdown ?? '');
    const record = {
      id: randomUUID(),
      kind: change.kind,
      pageId: saved.id,
      // A saved StoredPage has no `title` field; the frontmatter fallback supplies it.
      title:
        /** @type {{ title?: string }} */ (saved).title ||
        String(saved.frontmatter?.title ?? ''),
      path: saved.path,
      before: response.before,
      revision: saved.revision,
      ...(change.fields ? { fields: change.fields } : {}),
      ...changeSize(page?.markdown ?? '', saved.markdown ?? ''),
      ...(diff ? { diff } : {}),
      status: 'applied',
    };
    context.changes.push(record);
    context.sources.add(saved.id);
    // Later tools in this answer (search_notes, list_recent_notes) read the
    // list fields (`title`, `modifiedAt`, …), so keep the list() shape.
    const summary = (await store.list()).find((item) => item.id === saved.id);
    const listed = context.pages.findIndex((item) => item.id === saved.id);
    if (listed >= 0)
      if (summary) context.pages[listed] = summary;
      else context.pages.splice(listed, 1);
    else if (summary) context.pages.push(summary);
    return {
      ok: true,
      id: saved.id,
      path: saved.path,
      revision: saved.revision,
    };
  }

  /**
   * The note body after edit_note's replacements, or an error for the model.
   *
   * @param {string} base
   * @param {ToolArgs} args
   */
  function editedMarkdown(base, args) {
    let edits = args.edits;
    // Some models send the array as JSON text; a single change may come flat.
    if (typeof edits === 'string')
      try {
        edits = JSON.parse(edits);
      } catch {
        return { error: 'edits 必須是陣列' };
      }
    if (edits === undefined && args.old_text !== undefined)
      edits = [{ old_text: args.old_text, new_text: args.new_text }];
    if (!Array.isArray(edits) || !edits.length)
      return { error: '需要 old_text 與 new_text，或 edits' };
    let markdown = base;
    for (const [index, edit] of edits.entries()) {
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
    return { markdown };
  }

  /**
   * update_properties arguments as a frontmatter patch, or an error.
   *
   * @param {ToolArgs} args
   */
  function propertyPatch(args) {
    /** @type {Record<string, string | string[]>} */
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
    if (!Object.keys(frontmatter).length) return { error: '沒有要修改的欄位' };
    return { frontmatter };
  }

  /**
   * Review first: the change is checked like a real write but kept as a
   * pending proposal (one per note per answer) that the user applies.
   * Later edits in the same answer build on the proposed text.
   *
   * @param {string} name
   * @param {ToolArgs} args
   * @param {ToolContext} context
   */
  async function propose(name, args, context) {
    if (context.proposals.length >= MAX_WRITES)
      return { error: `一次回答最多提出 ${MAX_WRITES} 項修改` };
    const note = '已提出修改，使用者會在對話中檢視差異後決定是否套用';
    if (name === 'create_note') {
      const title = String(args.title ?? '')
        .trim()
        .slice(0, 200);
      const markdown = String(args.markdown ?? '');
      if (!title) return { error: '需要標題' };
      checkAiMdx('', markdown);
      context.proposals.push({
        id: randomUUID(),
        kind: 'create',
        title,
        markdown: markdown.trim(),
        checked: true,
        status: 'pending',
      });
      return { ok: true, proposed: true, note };
    }
    const found = await current(context, args);
    if (!found.page) return found;
    const { page } = found;
    // Applied in the editor, which verifies it still shows this exact text.
    const editorBase =
      found.editor && context.editorDraft
        ? { base: 'editor', baseFingerprint: context.editorDraft.fingerprint }
        : {};
    context.drafts ??= new Map();
    // One proposal per note per answer, so applying one never makes
    // another stale: body and property changes share it.
    const existing = context.proposals.find(
      (item) =>
        (item.kind === 'edit' || item.kind === 'properties') &&
        item.pageId === page.id
    );
    const base = {
      pageId: page.id,
      // A StoredPage read from disk has no `title`; the frontmatter fallback supplies it.
      title:
        /** @type {{ title?: string }} */ (page).title ||
        String(page.frontmatter?.title ?? ''),
      path: page.path,
      revision: page.revision,
      ...editorBase,
      status: 'pending',
    };
    /** @param {Record<string, unknown>} record */
    const save = (record) => {
      if (existing) Object.assign(existing, record);
      else context.proposals.push({ id: randomUUID(), ...record });
      context.sources.add(page.id);
      return {
        ok: true,
        proposed: true,
        id: page.id,
        revision: page.revision,
        note,
      };
    };
    if (name === 'edit_note' || name === 'write_note') {
      const before = context.drafts.get(page.id) ?? page.markdown;
      const next =
        name === 'write_note'
          ? { markdown: String(args.markdown ?? '') }
          : editedMarkdown(before, args);
      if (next.error) return next;
      // Error messages are never empty, so no error means `markdown` is set.
      const { markdown } = /** @type {{ markdown: string }} */ (next);
      if (markdown === before) return { error: '內容沒有變更' };
      checkAiMdx(page.markdown, markdown, format(page));
      context.drafts.set(page.id, markdown);
      const listed = context.pages.findIndex((item) => item.id === page.id);
      if (listed >= 0)
        context.pages[listed] = { ...context.pages[listed], markdown };
      const diff = changeDiff(page.markdown, markdown);
      return save({
        ...base,
        kind: 'edit',
        markdown,
        ...changeSize(page.markdown, markdown),
        diff: diff || undefined,
      });
    }
    if (name === 'update_properties') {
      const patch = propertyPatch(args);
      if (patch.error) return patch;
      const frontmatter = {
        ...(existing?.frontmatter ?? {}),
        ...patch.frontmatter,
      };
      return save({
        ...base,
        kind: existing?.kind === 'edit' ? 'edit' : 'properties',
        frontmatter,
        fields: Object.keys(frontmatter),
      });
    }
    return { error: `未知工具 ${name}` };
  }

  /**
   * @param {string} name
   * @param {ToolArgs} args
   * @param {ToolContext} context
   */
  async function run(name, args, context) {
    if (name === 'list_files') return listFiles(context, args);
    if (name === 'read_file') return readAttachment(context, args);
    if (name === 'read_note_images') return readNoteImages(context, args);
    if (!context.allowEdits) {
      if (context.readOnly || !Array.isArray(context.proposals))
        return { error: '目前只允許提出建議，不能直接修改' };
      return propose(name, args, context);
    }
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
    if (found.editor)
      return { error: '使用者正在編輯這篇筆記，只能提出修改建議' };
    const { page } = found;
    if (name === 'edit_note' || name === 'write_note') {
      const next =
        name === 'write_note'
          ? { markdown: String(args.markdown ?? '') }
          : editedMarkdown(page.markdown, args);
      if (next.error) return next;
      // Error messages are never empty, so no error means `markdown` is set.
      const { markdown } = /** @type {{ markdown: string }} */ (next);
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
      const patch = propertyPatch(args);
      if (patch.error) return patch;
      return write(
        context,
        page,
        {
          requestId: randomUUID(),
          path: page.path,
          revision: page.revision,
          frontmatter: patch.frontmatter,
          markdown: page.markdown,
        },
        {
          kind: 'properties',
          fields: Object.keys(
            // Error messages are never empty, so no error means a patch.
            /** @type {Record<string, unknown>} */ (patch.frontmatter)
          ),
        }
      );
    }
    return { error: `未知工具 ${name}` };
  }

  /**
   * The answer ended: open editors stop showing the AI as active.
   *
   * @param {ToolContext} context
   */
  function finish(context) {
    if (context.changes.length || context.allowEdits)
      return activity.done?.(context.turnId, context.changes);
  }

  return { run, finish };
}
