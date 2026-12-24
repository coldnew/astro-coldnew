// @ts-check
/** @import { ContentStore, NotePayload, PageSummary, StoredPage } from './note-types' */
import { existsSync, readFileSync } from 'node:fs';
import {
  liveTrashDescendants,
  matchesTrashGroup,
  trashedWith,
} from '../../src/lib/trash-pages.mjs';
import { timeNotePhase, timeNotePhaseSync } from '../lib/note-timing.mjs';
import { createWorkspaceContentStore } from '../workspace/workspace-content-store.mjs';
import { withWorkspaceSource } from '../workspace/workspace-transition.mjs';
import { ContentError } from './content-errors.mjs';
import { stringifyNote } from './note-paths.mjs';

export { ContentError } from './content-errors.mjs';

import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { isPublicData } from './content-policy.mjs';
import {
  comparePages,
  pagePosition,
  positionBetween,
} from './page-position.mjs';

const revision = (/** @type {string} */ raw) =>
  createHash('sha256').update(raw).digest('hex');
const slugify = (/** @type {unknown} */ value) =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/^\.+/, '') || 'untitled';

/**
 * @param {string} root
 * @param {{ workspaceLayout?: boolean }} [options]
 * @returns {ContentStore}
 */
export function createContentStore(root, { workspaceLayout } = {}) {
  root = path.resolve(root);
  if (
    workspaceLayout === undefined &&
    existsSync(path.join(root, '.layout.json'))
  ) {
    let layout;
    try {
      layout = JSON.parse(
        readFileSync(path.join(root, '.layout.json'), 'utf8')
      );
    } catch {
      throw new ContentError(
        '筆記目錄設定損壞，請從 Git 還原 .layout.json',
        409
      );
    }
    if (layout.version !== 1 || layout.layout !== 'workspace-title')
      throw new ContentError('不支援的筆記目錄設定', 409);
    workspaceLayout = true;
  }
  if (workspaceLayout)
    return createWorkspaceContentStore(
      root,
      createContentStore(root, { workspaceLayout: false })
    );
  const sourceRoot = root;
  /**
   * @template T
   * @param {() => T | Promise<T>} operation
   */
  const serial = (operation) => withWorkspaceSource(sourceRoot, operation);
  /** @param {unknown} value */
  async function resolve(value) {
    root = await realpath(root);
    if (
      typeof value !== 'string' ||
      !/\.mdx?$/.test(value) ||
      value.includes('\0') ||
      value.includes('\\')
    )
      throw new ContentError('Invalid document path');
    const full = path.resolve(root, value);
    if (
      !full.startsWith(`${root}${path.sep}`) ||
      value.split('/').some((part) => part.startsWith('.'))
    )
      throw new ContentError('Invalid document path');
    // Refuse symlinks anywhere along the path, including the file itself.
    let current = root;
    for (const part of path.relative(root, full).split(path.sep)) {
      current = path.join(current, part);
      try {
        if ((await realpath(current)) !== current)
          throw new ContentError('Symlink paths are not editable');
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
          throw error;
      }
    }
    return full;
  }
  /**
   * @param {unknown} value
   * @returns {Promise<StoredPage>}
   */
  async function read(value) {
    const full = await resolve(value);
    let raw;
    try {
      raw = await readFile(full, 'utf8');
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        throw new ContentError('Document not found', 404);
      throw error;
    }
    const parsed = matter(raw);
    // resolve() accepted it, so it is a document path string.
    const routeId = /** @type {string} */ (value).replace(/\.mdx?$/, '');
    return {
      path: /** @type {string} */ (value),
      id: parsed.data.id || `legacy:${routeId}`,
      routeId,
      frontmatter: parsed.data,
      workspaceId: parsed.data.workspaceId ?? 'blog',
      markdown: parsed.content,
      revision: revision(raw),
      previewUrl: `/blog/${routeId.toLowerCase()}/`,
    };
  }
  /**
   * Parsed summaries keyed by path and file identity (mtime, ctime, size,
   * inode), so listing re-reads only files that changed. Disk stays the
   * source: any edit, including one made outside the app, changes the key.
   */
  /** @type {Map<string, { key: string, post: PageSummary }>} */
  const listCache = new Map();
  /** @returns {Promise<PageSummary[]>} */
  async function list() {
    root = await realpath(root);
    /** @type {string[]} */
    const files = [];
    /** @param {string} dir */
    async function walk(dir, prefix = '') {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const value = `${prefix}${entry.name}`;
        if (entry.isDirectory())
          await walk(path.join(dir, entry.name), `${value}/`);
        else if (entry.isFile() && /\.mdx?$/.test(value)) files.push(value);
      }
    }
    /**
     * @param {string} value
     * @returns {Promise<PageSummary>}
     */
    async function summarize(value) {
      const info = await stat(path.join(root, value));
      const key = `${info.mtimeMs}:${info.ctimeMs}:${info.size}:${info.ino}`;
      const cached = listCache.get(value);
      if (cached?.key === key) return { ...cached.post };
      const post = await read(value);
      const data = post.frontmatter;
      const summary = {
        ...post,
        favorite: data.favorite === true,
        template: data.template === true,
        // A new note's file is named by its id: that path is no title.
        title:
          data.title ||
          (path.posix.basename(post.routeId) === post.id
            ? '未命名筆記'
            : post.routeId),
        description: data.description || '',
        date: data.date ?? null,
        updatedDate: data.updatedDate ?? data.updated ?? null,
        published: isPublicData(data),
        tags: data.tags || [],
        category: data.category || '',
        parentId: data.parentId || '',
        order: data.order || 0,
        position: data.position,
        deletedAt: data.deletedAt || '',
        // Private page decoration; never exported to the public blog.
        icon: typeof data.icon === 'string' ? data.icon : '',
        cover: typeof data.cover === 'string' ? data.cover : '',
        createdAt: info.birthtime.toISOString(),
        modifiedAt: info.mtime.toISOString(),
      };
      listCache.set(value, { key, post: summary });
      return { ...summary };
    }
    await walk(root);
    // Concurrent stats (and reads of changed files), in bounded chunks.
    const posts = [];
    for (let at = 0; at < files.length; at += 256)
      posts.push(
        ...(await Promise.all(files.slice(at, at + 256).map(summarize)))
      );
    const seen = new Set(files);
    for (const value of listCache.keys())
      if (!seen.has(value)) listCache.delete(value);
    return posts;
  }
  /**
   * `known`: a listing taken once by a batch, instead of one per save.
   *
   * @param {NotePayload} payload
   * @param {PageSummary[]} [known]
   * @returns {Promise<StoredPage>}
   */
  async function saveInternal(payload, transferring = false, known) {
    const pages = known ? async () => known : list;
    const createId = payload.createId ?? randomUUID();
    const value =
      payload.path ||
      `${
        typeof payload.frontmatter?.title === 'string' &&
        payload.frontmatter.title.trim()
          ? slugify(payload.frontmatter.title)
          : createId
      }.mdx`;
    const full = await resolve(value);
    /** @type {StoredPage | undefined} */
    let previous;
    try {
      previous = await read(value);
    } catch (error) {
      if (/** @type {{ status?: number }} */ (error).status !== 404)
        throw error;
    }
    if (previous && payload.revision !== previous.revision)
      throw new ContentError(
        'Document changed on disk. Reload before saving.',
        409
      );
    if (!previous && payload.revision)
      throw new ContentError('Document was removed on disk.', 409);
    const data = { ...previous?.frontmatter, ...payload.frontmatter };
    if (data.title != null && typeof data.title !== 'string')
      throw new ContentError('Title must be a string');
    if (typeof data.title === 'string' && !data.title.trim()) delete data.title;
    if (
      payload.preserveEmptyFields !== undefined &&
      (!Array.isArray(payload.preserveEmptyFields) ||
        !payload.preserveEmptyFields.every(
          (/** @type {unknown} */ key) => typeof key === 'string'
        ))
    )
      throw new ContentError('Invalid null metadata fields');
    const preserveEmpty = new Set(payload.preserveEmptyFields ?? []);
    // Clearing fields is explicit; unknown fields survive edits.
    for (const [key, field] of Object.entries(data)) {
      if (previous && !Object.hasOwn(payload.frontmatter ?? {}, key)) continue;
      if ((field === null || field === '') && preserveEmpty.has(key)) continue;
      if (field === '' || field == null) delete data[key];
    }
    if (!previous && payload.createId !== undefined) {
      if (
        typeof payload.createId !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          payload.createId
        )
      )
        throw new ContentError('Invalid creation identity');
      if ((await list()).some((page) => page.id === payload.createId))
        throw new ContentError('Creation identity already exists', 409);
    }
    data.id = previous?.id || createId;
    data.workspaceId ??=
      previous?.workspaceId ??
      (data.parentId
        ? (await pages()).find((page) => page.id === data.parentId)?.workspaceId
        : undefined) ??
      'personal';
    if (
      typeof data.workspaceId !== 'string' ||
      !/^[a-z0-9-]{1,80}$/.test(data.workspaceId)
    )
      throw new ContentError('Invalid workspace ID');
    if (previous && data.workspaceId !== previous.workspaceId && !transferring)
      throw new ContentError(
        'Use the workspace transfer action to move a page'
      );
    if (!previous && data.published === undefined) data.published = false;
    if (data.published !== undefined && typeof data.published !== 'boolean')
      throw new ContentError('published must be boolean');
    if (
      data.order !== undefined &&
      (typeof data.order !== 'number' || !Number.isFinite(data.order))
    )
      throw new ContentError('Invalid order');
    if (
      data.position !== undefined &&
      (typeof data.position !== 'string' ||
        !/^[0-9a-f]*[1-9a-f]$/.test(data.position))
    )
      throw new ContentError('Invalid page position');
    if (data.parentId) {
      const posts = await pages();
      const byId = new Map(
        posts.filter((post) => !post.deletedAt).map((post) => [post.id, post])
      );
      let parent = data.parentId;
      const visited = new Set([data.id]);
      while (parent) {
        if (visited.has(parent))
          throw new ContentError('Page hierarchy cannot contain cycles');
        visited.add(parent);
        const page = byId.get(parent);
        if (!page) throw new ContentError('Parent page does not exist');
        if (page.workspaceId !== data.workspaceId)
          throw new ContentError('Parent must belong to the same workspace');
        parent = page.parentId;
      }
    }
    const raw = timeNotePhaseSync('serialization', () =>
      stringifyNote(payload.markdown ?? previous?.markdown ?? '', data)
    );
    // Internal save receipts are persisted before bytes can change on disk.
    const confirmation = {
      id: data.id,
      path: value,
      revision: revision(raw),
      workspaceId: data.workspaceId,
    };
    if (typeof payload.prepareWrite === 'function')
      await payload.prepareWrite(confirmation);
    await mkdir(path.dirname(full), { recursive: true });
    const temp = path.join(
      path.dirname(full),
      `.${path.basename(full)}.${randomUUID()}.tmp`
    );
    try {
      await timeNotePhase('write', async () => {
        await writeFile(temp, raw, { encoding: 'utf8', flag: 'wx' });
        // Recheck external changes after serialization and before replacement.
        if (
          previous &&
          revision(await readFile(full, 'utf8')) !== previous.revision
        )
          throw new ContentError('Document changed on disk.', 409);
        // Rearranging the page tree is not an edit: keep the old modified time.
        if (previous && payload.keepModified) {
          const { atime, mtime } = await stat(full);
          await utimes(temp, atime, mtime);
        }
        if (previous) await rename(temp, full);
        else {
          try {
            await link(temp, full);
          } catch (error) {
            if (/** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST')
              throw new ContentError('Document already exists', 409);
            throw error;
          }
        }
      });
      if (typeof payload.commitWrite === 'function')
        await payload.commitWrite(confirmation);
    } finally {
      await unlink(temp).catch(() => {});
    }
    return read(value);
  }
  /** @param {NotePayload} payload */
  async function move(payload) {
    if (!['before', 'inside', 'after', 'root'].includes(payload.placement))
      throw new ContentError('Invalid move placement');
    const post = await read(payload.path);
    if (post.frontmatter.deletedAt)
      throw new ContentError('Restore this page before moving it');
    if (post.revision !== payload.revision)
      throw new ContentError(
        'Document changed on disk. Reload before moving.',
        409
      );
    const pages = (await list()).filter(
      (page) => !page.deletedAt && page.id !== post.id
    );
    const target =
      payload.placement === 'root'
        ? undefined
        : pages.find((page) => page.path === payload.targetPath);
    if (payload.placement !== 'root' && !target)
      throw new ContentError('Move target does not exist');
    if (target && target.workspaceId !== post.workspaceId)
      throw new ContentError('Move target must belong to the same workspace');
    if (target && target.revision !== payload.targetRevision)
      throw new ContentError(
        'Move target changed on disk. Refresh before moving.',
        409
      );
    const parentId =
      payload.placement === 'inside'
        ? /** @type {PageSummary} */ (target).id
        : target?.parentId || '';
    const siblings = pages
      .filter(
        (page) =>
          page.parentId === parentId && page.workspaceId === post.workspaceId
      )
      .sort(comparePages);
    let order = 0;
    let before, after;
    if (payload.placement === 'before' || payload.placement === 'after') {
      // Every placement but `root` has a target (checked above).
      const index = siblings.findIndex(
        (page) => page.id === /** @type {PageSummary} */ (target).id
      );
      order = /** @type {PageSummary} */ (target).order;
      const lower =
        payload.placement === 'before' ? siblings[index - 1] : target;
      const upper =
        payload.placement === 'before' ? target : siblings[index + 1];
      if (lower?.order === order) before = pagePosition(lower);
      if (upper?.order === order) after = pagePosition(upper);
    } else {
      const last = siblings.at(-1);
      if (last) {
        order = last.order;
        before = pagePosition(last);
      }
    }
    return saveInternal({
      path: post.path,
      revision: post.revision,
      frontmatter: {
        parentId: parentId || null,
        order,
        position: positionBetween(before, after),
      },
      markdown: post.markdown,
      keepModified: true,
    });
  }
  /**
   * Moves a page and the pages below it to the trash, like Notion. The
   * sub-pages are marked `deletedWith` so restoring the page brings them
   * back together; they keep their place under it. Returns the page with
   * `trashed`: the ids of every page moved.
   */
  /** @param {NotePayload} payload */
  async function trash(payload) {
    const post = await read(payload.path);
    if (payload.revision !== post.revision)
      throw new ContentError('這一頁已在別處變更，請重新整理後再試。', 409);
    if (post.frontmatter.deletedAt) return { ...post, trashed: [] };
    const at = new Date().toISOString();
    const pages = await list();
    const below = liveTrashDescendants(pages, post);
    if (
      payload.expectedGroup !== undefined &&
      !matchesTrashGroup(
        [post, ...below, ...trashedWith(pages, post)],
        payload.expectedGroup
      )
    )
      throw new ContentError('確認後子頁已變更，請重新檢查。', 409);
    // Deepest first: a page is only saved while its parent still exists.
    for (const page of [...below].reverse())
      await saveInternal({
        path: page.path,
        revision: page.revision,
        markdown: page.markdown,
        frontmatter: { deletedAt: at, deletedWith: post.id, published: false },
      });
    const saved = await saveInternal({
      path: post.path,
      revision: post.revision,
      markdown: post.markdown,
      frontmatter: { deletedAt: at, deletedWith: null, published: false },
    });
    return { ...saved, trashed: [post.id, ...below.map((page) => page.id)] };
  }
  /** Restores a page and the sub-pages that were trashed with it. */
  /**
   * @param {NotePayload} payload
   * @returns {Promise<StoredPage>}
   */
  async function restore(payload, single = false) {
    const post = await read(payload.path);
    if (
      payload.revision !== post.revision ||
      (payload.id && payload.id !== post.id) ||
      (payload.workspaceId && payload.workspaceId !== post.workspaceId)
    )
      throw new ContentError('這一頁已在別處變更，請重新整理後再試。', 409);
    if (!post.frontmatter.deletedAt)
      throw new ContentError('只能還原垃圾桶裡的頁面。', 409);
    const pages = await list();
    const liveIds = new Set(
      pages
        .filter(
          (page) => page.workspaceId === post.workspaceId && !page.deletedAt
        )
        .map((page) => page.id)
    );
    const parentExists = liveIds.has(post.frontmatter.parentId);
    const saved = await saveInternal({
      path: post.path,
      revision: post.revision,
      markdown: post.markdown,
      ...(single ? { prepareWrite: payload.prepareWrite } : {}),
      frontmatter: {
        deletedAt: null,
        deletedWith: null,
        published: false,
        // A page whose parent is gone comes back at the top level.
        parentId: parentExists ? post.frontmatter.parentId : null,
      },
    });
    if (single) return saved;
    liveIds.add(post.id);
    // Use the same group as the trash list and purge. A moved/detached child
    // still belongs to this deletion; hierarchy alone is not the group identity.
    const pending = trashedWith(pages, post);
    while (pending.length) {
      const pendingIds = new Set(pending.map((page) => page.id));
      const ready = pending.findIndex((page) => !pendingIds.has(page.parentId));
      // Old cyclic/missing parents cannot hide a recovered page. Break the
      // cycle at one root, then restore its descendants with their hierarchy.
      const [page] = pending.splice(ready < 0 ? 0 : ready, 1);
      await saveInternal({
        path: page.path,
        revision: page.revision,
        markdown: page.markdown,
        frontmatter: {
          deletedAt: null,
          deletedWith: null,
          published: false,
          parentId: liveIds.has(page.parentId) ? page.parentId : null,
        },
      });
      liveIds.add(page.id);
    }
    return saved;
  }
  /**
   * Deletes a trashed page's file for good, with the sub-pages trashed
   * together with it. Git history keeps earlier versions; attachments stay.
   */
  /** @param {NotePayload} payload */
  async function purge(payload) {
    const post = await read(payload.path);
    if (payload.revision !== post.revision)
      throw new ContentError('這一頁已在別處變更，請重新整理後再試。', 409);
    if (!post.frontmatter.deletedAt)
      throw new ContentError('只能永久刪除垃圾桶裡的頁面', 400);
    const pages = await list();
    const files = [post, ...trashedWith(pages, post)];
    if (
      payload.expectedGroup !== undefined &&
      !matchesTrashGroup(files, payload.expectedGroup)
    )
      throw new ContentError('確認後子頁已變更，請重新檢查。', 409);
    for (const page of files) await unlink(await resolve(page.path));
    return files.map((page) => page.id);
  }
  /** @param {NotePayload} payload */
  async function transfer(payload) {
    const post = await read(payload.path);
    if (post.revision !== payload.revision)
      throw new ContentError('Document changed on disk.', 409);
    if (post.frontmatter.deletedAt)
      throw new ContentError('Restore this page before moving it');
    if (post.workspaceId === payload.workspaceId) return post;
    if ((await list()).some((page) => page.parentId === post.id))
      throw new ContentError('Move child pages before changing workspace');
    return saveInternal(
      {
        path: post.path,
        revision: post.revision,
        frontmatter: {
          workspaceId: payload.workspaceId,
          parentId: null,
          order: 0,
          position: null,
        },
      },
      true
    );
  }
  return {
    read: (value) => serial(() => read(value)),
    list: () => serial(list),
    transfer: (payload) => serial(() => transfer(payload)),
    move: (payload) => serial(() => move(payload)),
    save: (payload) => serial(() => saveInternal(payload)),
    /** New pages in one go (e.g. CSV rows): the workspace is listed once. */
    createMany: (payloads) =>
      serial(async () => {
        const known = await list();
        const created = [];
        for (const payload of payloads) {
          if (payload.revision)
            throw new ContentError('createMany only creates pages');
          created.push(await saveInternal(payload, false, known));
        }
        return created;
      }),
    trash: (payload) => serial(() => trash(payload)),
    restore: (payload) => serial(() => restore(payload)),
    // Internal journaled restoration writes exactly one reviewed page.
    restoreOne: (payload) => serial(() => restore(payload, true)),
    purge: (payload) => serial(() => purge(payload)),
  };
}
