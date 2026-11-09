import { createHash, randomUUID } from 'node:crypto';
import {
  copyFile,
  link,
  mkdir,
  readFile,
  realpath,
  unlink,
} from 'node:fs/promises';
import path from 'node:path';
import { writeAttachment } from './attachment-write.mjs';
import { ContentError } from './content-errors.mjs';
import {
  atomicNoteJson,
  chooseTitlePath,
  pathRedirects,
} from './note-paths.mjs';
import { localReference, noteReferences } from './note-references.mjs';

const hash = (raw) => createHash('sha256').update(raw).digest('hex');
const exists = async (file) => {
  try {
    await realpath(file);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};
// The workspace API and publication store can hold separate instances in one process.
const pendingRoots = new Map();
const canonical = (value) => /^[a-z0-9-]{1,80}\/[^/]+\.mdx?$/.test(value);
export function createWorkspaceContentStore(root, flat) {
  root = path.resolve(root);
  const journal = path.join(root, '.move.json');
  const full = (value) => {
    if (
      typeof value !== 'string' ||
      !value ||
      value.includes('\\') ||
      value.includes('\0') ||
      path.isAbsolute(value) ||
      value.split('/').some((part) => !part || part.startsWith('.'))
    )
      throw new ContentError('Invalid document path');
    const file = path.resolve(root, value);
    if (!file.startsWith(`${root}${path.sep}`))
      throw new ContentError('Invalid document path');
    return file;
  };
  async function safeFile(value) {
    const file = full(value);
    let current = root;
    for (const segment of path.relative(root, file).split(path.sep)) {
      current = path.join(current, segment);
      if ((await exists(current)) && (await realpath(current)) !== current)
        throw new ContentError('Symlink paths are not editable');
    }
    return file;
  }
  async function recover() {
    let move;
    try {
      move = JSON.parse(await readFile(journal, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw new ContentError('筆記移動紀錄損壞，請還原來源', 409);
    }
    if (
      move.version !== 1 ||
      typeof move.id !== 'string' ||
      typeof move.revision !== 'string'
    )
      throw new ContentError('筆記移動紀錄無效', 409);
    const from = await safeFile(move.from),
      to = await safeFile(move.to),
      redirects = await pathRedirects(root);
    if (redirects.redirects[move.from]?.target === move.to) {
      const target = await flat.read(move.to);
      if (target.id !== move.id)
        throw new ContentError('移動目的頁面 ID 不一致', 409);
      if (await exists(from)) {
        if (hash(await readFile(from, 'utf8')) !== move.revision)
          throw new ContentError('移動來源已變更，請保留兩份筆記後處理', 409);
        await unlink(from);
      }
    } else if (await exists(to)) {
      if (!(await exists(from)))
        throw new ContentError(
          '移動來源遺失，已保留目的檔與復原紀錄，請確認後還原',
          409
        );
      const target = await flat.read(move.to);
      if (target.id !== move.id)
        throw new ContentError('移動目的頁面 ID 不一致', 409);
      const folder = path.join(
        path.dirname(root),
        'backups',
        `note-move-${randomUUID()}`
      );
      await mkdir(folder, { recursive: true });
      await copyFile(to, path.join(folder, path.basename(to)));
      await unlink(to);
    }
    await unlink(journal);
  }
  const serial = (operation) => {
    const result = (pendingRoots.get(root) || Promise.resolve()).then(
      async () => {
        await recover();
        return operation();
      }
    );
    pendingRoots.set(
      root,
      result.then(
        () => undefined,
        () => undefined
      )
    );
    return result;
  };
  async function readInternal(value) {
    await safeFile(value);
    const redirects = await pathRedirects(root),
      entry = redirects.redirects[value];
    if (entry) {
      const page = await flat.read(entry.target);
      if (page.id !== entry.id)
        throw new ContentError('筆記路徑索引與頁面 ID 不一致', 409);
      return page;
    }
    return flat.read(value);
  }
  async function listInternal() {
    const redirects = await pathRedirects(root);
    const pages = (await flat.list()).filter(
      (page) => canonical(page.path) && !redirects.redirects[page.path]
    );
    const ids = new Set();
    for (const page of pages) {
      if (page.path.split('/')[0] !== page.workspaceId || ids.has(page.id))
        throw new ContentError(
          '筆記目錄／ID 不一致，請還原完整工作區來源',
          409
        );
      ids.add(page.id);
    }
    return pages;
  }
  async function destination(workspace, title, extension, id) {
    const occupied = new Map();
    for (const page of await listInternal())
      occupied.set(
        page.path.normalize('NFC').toLocaleLowerCase('en-US'),
        page.id
      );
    for (const [key, value] of Object.entries(
      (await pathRedirects(root)).redirects
    ))
      occupied.set(key.normalize('NFC').toLocaleLowerCase('en-US'), value.id);
    return chooseTitlePath(workspace, title, extension, occupied, id);
  }
  async function portableMarkdown(markdown, notePath) {
    if (!markdown) return markdown;
    const pages = await listInternal(),
      byPath = new Map(pages.map((page) => [page.path, page.id]));
    for (const [old, entry] of Object.entries(
      (await pathRedirects(root)).redirects
    ))
      byPath.set(old, entry.id);
    return noteReferences(
      markdown,
      notePath.endsWith('.md') ? 'md' : 'mdx',
      (value) => {
        const reference = localReference(value, notePath);
        return reference && !reference.suffix && byPath.has(reference.target)
          ? `page:${byPath.get(reference.target)}`
          : value;
      }
    ).markdown;
  }
  async function copyAttachments(page, workspace) {
    const { references } = noteReferences(
      page.markdown,
      page.path.endsWith('.md') ? 'md' : 'mdx'
    );
    if (typeof page.frontmatter.heroImage === 'string')
      references.push(page.frontmatter.heroImage);
    if (typeof page.frontmatter.cover === 'string')
      references.push(page.frontmatter.cover);
    const verified = new Set();
    try {
      for (const value of references) {
        const reference = localReference(value, page.path);
        if (
          !reference ||
          !path.posix.extname(reference.target) ||
          /\.mdx?$/.test(reference.target) ||
          value.startsWith('/blog/')
        )
          continue;
        if (!reference.target.startsWith(`${page.workspaceId}/`))
          throw new ContentError('附件不屬於目前工作區，請先整理附件位置', 409);
        const source = await safeFile(reference.target),
          relative = reference.target.slice(page.workspaceId.length + 1),
          target = await safeFile(`${workspace}/${relative}`);
        if (!(await exists(source)))
          throw new ContentError(`Missing attachment: ${value}`);
        const bytes = await readFile(source);
        // Exact destination names are part of the MDX references. Reuse only
        // identical bytes; never silently rename or replace a peer's file.
        await writeAttachment(
          root,
          path.dirname(target),
          path.basename(target),
          bytes,
          {
            deduplicate: true,
          }
        );
        verified.add(relative);
        if (!bytes.equals(await readFile(source)))
          throw new ContentError(
            '來源附件在複製期間已變更，請核對後再轉移',
            409
          );
      }
    } catch (cause) {
      const error = new ContentError(
        `附件準備未完成，本次尚未移動原工作區的筆記。已核對 ${verified.size} 份目標附件，完整副本會保留；請處理原因後再重試，重試會重新核對內容。${cause instanceof Error ? cause.message : String(cause)}`,
        cause?.status ?? 500
      );
      error.code = 'ATTACHMENT_TRANSFER_INCOMPLETE';
      throw error;
    }
  }

  async function relocate(page, target, operation) {
    if (page.path === target) return operation(page.path, page.revision);
    const from = await safeFile(page.path),
      to = await safeFile(target);
    const before = await pathRedirects(root);
    await mkdir(path.dirname(to), { recursive: true });
    await atomicNoteJson(journal, {
      version: 1,
      id: page.id,
      from: page.path,
      to: target,
      revision: page.revision,
    });
    let created = false;
    try {
      await link(from, to);
      created = true;
      const current = await flat.read(target);
      const result = await operation(target, current.revision);
      if (hash(await readFile(from, 'utf8')) !== page.revision)
        throw new ContentError('Document changed on disk.', 409);
      const redirects = { ...before.redirects };
      for (const entry of Object.values(redirects))
        if (entry.id === page.id) entry.target = target;
      delete redirects[target];
      redirects[page.path] = { id: page.id, target };
      await atomicNoteJson(path.join(root, '.paths.json'), {
        version: 1,
        redirects,
      });
      await unlink(from);
      await unlink(journal);
      return result;
    } catch (error) {
      if (!created) {
        await unlink(journal).catch(() => {});
        if (error.code === 'EEXIST')
          throw new ContentError('Document already exists', 409);
        throw error;
      }
      await recover();
      throw error;
    }
  }
  async function save(payload) {
    let previous;
    if (payload.path) {
      try {
        previous = await readInternal(payload.path);
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    if (previous && payload.revision !== previous.revision)
      throw new ContentError(
        'Document changed on disk. Reload before saving.',
        409
      );
    if (!previous && payload.revision)
      throw new ContentError('Document was removed on disk.', 409);
    const parent = payload.frontmatter?.parentId
      ? (await listInternal()).find(
          (page) => page.id === payload.frontmatter.parentId
        )
      : undefined;
    const workspace =
      payload.frontmatter?.workspaceId ??
      previous?.workspaceId ??
      parent?.workspaceId ??
      'personal';
    if (previous && workspace !== previous.workspaceId)
      throw new ContentError(
        'Use the workspace transfer action to move a page'
      );
    const title = payload.frontmatter?.title ?? previous?.frontmatter.title;
    if (typeof title !== 'string' || !title.trim())
      throw new ContentError('Title is required');
    const target = await destination(
      workspace,
      title,
      (previous?.path || payload.path)?.endsWith('.md') ? '.md' : '.mdx',
      previous?.id
    );
    if (payload.markdown !== undefined)
      payload = {
        ...payload,
        markdown: await portableMarkdown(
          payload.markdown,
          previous?.path || target
        ),
      };
    if (previous)
      return relocate(previous, target, (file, revision) =>
        flat.save({ ...payload, path: file, revision })
      );
    await safeFile(target);
    return flat.save({ ...payload, path: target, revision: undefined });
  }
  async function transfer(payload) {
    const page = await readInternal(payload.path);
    if (page.revision !== payload.revision)
      throw new ContentError('Document changed on disk.', 409);
    if (page.frontmatter.deletedAt)
      throw new ContentError('Restore this page before moving it');
    if (page.workspaceId === payload.workspaceId) return page;
    if ((await listInternal()).some((item) => item.parentId === page.id))
      throw new ContentError('Move child pages before changing workspace');
    const target = await destination(
      payload.workspaceId,
      page.frontmatter.title,
      path.extname(page.path),
      page.id
    );
    await copyAttachments(page, payload.workspaceId);
    const markdown = await portableMarkdown(page.markdown, page.path);
    return relocate(page, target, async (file, revision) => {
      const moved = await flat.transfer({ ...payload, path: file, revision });
      return markdown === moved.markdown
        ? moved
        : flat.save({ path: moved.path, revision: moved.revision, markdown });
    });
  }
  /** New pages under one listing; titles get distinct paths in order. */
  async function createMany(payloads) {
    const pages = await listInternal();
    const occupied = new Map();
    for (const page of pages)
      occupied.set(
        page.path.normalize('NFC').toLocaleLowerCase('en-US'),
        page.id
      );
    for (const [key, value] of Object.entries(
      (await pathRedirects(root)).redirects
    ))
      occupied.set(key.normalize('NFC').toLocaleLowerCase('en-US'), value.id);
    const planned = [];
    for (const payload of payloads) {
      if (payload.revision || payload.path)
        throw new ContentError('createMany only creates pages');
      const parent = payload.frontmatter?.parentId
        ? pages.find((page) => page.id === payload.frontmatter.parentId)
        : undefined;
      const workspace =
        payload.frontmatter?.workspaceId ?? parent?.workspaceId ?? 'personal';
      const title = payload.frontmatter?.title;
      if (typeof title !== 'string' || !title.trim())
        throw new ContentError('Title is required');
      const target = chooseTitlePath(workspace, title, '.mdx', occupied);
      occupied.set(target.normalize('NFC').toLocaleLowerCase('en-US'), '');
      await safeFile(target);
      planned.push({
        ...payload,
        path: target,
        markdown: await portableMarkdown(payload.markdown, target),
      });
    }
    return flat.createMany(planned);
  }
  const withPage = (method, payload) =>
    serial(async () => {
      const page = await readInternal(payload.path);
      const next = { ...payload, path: page.path };
      if (payload.targetPath)
        next.targetPath = (await readInternal(payload.targetPath)).path;
      return flat[method](next);
    });
  return {
    workspaceLayout: true,
    read: (value) => serial(() => readInternal(value)),
    list: () => serial(() => listInternal()),
    save: (payload) => serial(() => save(payload)),
    createMany: (payloads) => serial(() => createMany(payloads)),
    transfer: (payload) => serial(() => transfer(payload)),
    move: (payload) => withPage('move', payload),
    trash: (payload) => withPage('trash', payload),
    restore: (payload) => withPage('restore', payload),
    restoreOne: (payload) => withPage('restoreOne', payload),
    purge: (payload) => withPage('purge', payload),
  };
}
