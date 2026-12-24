// @ts-check
/** @import { ContentStore, NotePayload, PageSummary, StoredPage } from '../content/note-types' */
import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  mkdir,
  open,
  readFile,
  realpath,
  unlink,
} from 'node:fs/promises';
import path from 'node:path';
import { writeAttachment } from '../content/attachment-write.mjs';
import { ContentError } from '../content/content-errors.mjs';
import {
  atomicNoteJson,
  chooseTitlePath,
  pathRedirectState,
  pathRedirects,
} from '../content/note-paths.mjs';
import { localReference, noteReferences } from '../content/note-references.mjs';
import { withWorkspaceSource } from './workspace-transition.mjs';

const hash = (/** @type {string} */ raw) =>
  createHash('sha256').update(raw).digest('hex');
const exists = async (/** @type {string} */ file) => {
  try {
    await realpath(file);
    return true;
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
      return false;
    throw error;
  }
};
const canonical = (/** @type {string} */ value) =>
  /^[a-z0-9-]{1,80}\/[^/]+\.mdx?$/.test(value);
/**
 * The workspace-title layout over a flat store: pages live at
 * `<workspace>/<title>.mdx`, and renames go through a move journal.
 *
 * @param {string} root
 * @param {ContentStore} flat the same root read as a flat store
 * @param {{ writeJson?: typeof atomicNoteJson }} [options]
 * @returns {ContentStore}
 */
export function createWorkspaceContentStore(
  root,
  flat,
  { writeJson = atomicNoteJson } = {}
) {
  root = path.resolve(root);
  const journal = path.join(root, '.move.json');
  const full = (/** @type {unknown} */ value) => {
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
  /** @param {unknown} value */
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
  /** @param {string} file */
  async function removeSynced(file) {
    await unlink(file);
    const directory = await open(path.dirname(file), 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  }
  /** @param {string} [expectedJournal] */
  async function recover(expectedJournal) {
    let move, raw;
    try {
      raw = await readFile(journal, 'utf8');
      if (expectedJournal !== undefined && raw !== expectedJournal)
        throw new ContentError(
          '移動紀錄已被其他操作更換，停止清理並保留檔案',
          409
        );
      move = JSON.parse(raw);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return;
      throw new ContentError(
        '筆記移動紀錄損壞，請保留來源與 .move.json 後核對',
        409
      );
    }
    if (
      move?.version !== 1 ||
      !move.id ||
      typeof move.id !== 'string' ||
      typeof move.revision !== 'string' ||
      !/^[a-f0-9]{64}$/.test(move.revision) ||
      !canonical(move.from) ||
      !canonical(move.to) ||
      move.from.normalize('NFC').toLocaleLowerCase('en-US') ===
        move.to.normalize('NFC').toLocaleLowerCase('en-US')
    )
      throw new ContentError(
        '筆記移動紀錄無效，未刪除任何來源，請保留 .move.json 後核對',
        409
      );
    const from = await safeFile(move.from),
      to = await safeFile(move.to);
    const { value: redirects, raw: indexRaw } = await pathRedirectState(root);
    const entry = redirects.redirects[move.from];
    if (entry && (entry.id !== move.id || entry.target !== move.to))
      throw new ContentError(
        '移動紀錄與路徑索引不一致，已保留兩份筆記與紀錄',
        409
      );
    const sourceExists = await exists(from),
      targetExists = await exists(to);
    if (!sourceExists && !targetExists)
      throw new ContentError(
        '移動來源與目的檔皆遺失，已保留復原紀錄，請先備份後核對',
        409
      );
    if (sourceExists) {
      const source = await flat.read(move.from);
      if (source.id !== move.id || source.revision !== move.revision)
        throw new ContentError(
          '移動來源已變更或 ID 不符，請保留兩份筆記與紀錄後處理',
          409
        );
    }
    const unchanged = async () => {
      if (
        (await readFile(journal, 'utf8')) !== raw ||
        (await pathRedirectState(root)).raw !== indexRaw
      )
        throw new ContentError(
          '復原期間的移動紀錄或索引已變更，停止清理並保留來源',
          409
        );
    };
    let backup;
    if (entry) {
      const target = await flat.read(move.to);
      if (target.id !== move.id || target.workspaceId !== move.to.split('/')[0])
        throw new ContentError(
          '移動目的頁面 ID 或工作區不一致，未清理來源',
          409
        );
      await unchanged();
      if (sourceExists) await removeSynced(from);
    } else if (targetExists) {
      if (!sourceExists)
        throw new ContentError(
          '移動來源遺失，已保留目的檔與復原紀錄，請確認後還原',
          409
        );
      const target = await flat.read(move.to);
      if (target.id !== move.id)
        throw new ContentError('移動目的頁面 ID 不一致', 409);
      const bytes = await readFile(to);
      backup = path.join(
        path.dirname(root),
        'backups',
        `note-move-${randomUUID()}`
      );
      await writeAttachment(
        path.dirname(root),
        backup,
        path.basename(to),
        bytes,
        { deduplicate: true }
      );
      const latest = await flat.read(move.to);
      if (
        latest.revision !== target.revision ||
        !bytes.equals(await readFile(to))
      )
        throw new ContentError(
          '移動目的檔在備份期間變更，已保留兩份筆記及備份，未刪除',
          409
        );
      await unchanged();
      await removeSynced(to);
    }
    await unchanged();
    await removeSynced(journal);
    return { committed: Boolean(entry), backup };
  }
  // Every local store instance and the SSE reader share the same source queue.
  /**
   * @template T
   * @param {() => T | Promise<T>} operation
   */
  const serial = (operation) =>
    withWorkspaceSource(root, async () => {
      await recover();
      return operation();
    });
  /**
   * @param {unknown} value
   * @returns {Promise<StoredPage>}
   */
  async function readInternal(value) {
    await safeFile(value);
    const redirects = await pathRedirects(root),
      entry = redirects.redirects[/** @type {string} */ (value)];
    if (entry) {
      const page = await flat.read(entry.target);
      if (page.id !== entry.id)
        throw new ContentError('筆記路徑索引與頁面 ID 不一致', 409);
      return page;
    }
    return flat.read(value);
  }
  /** @returns {Promise<PageSummary[]>} */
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
  /**
   * @param {unknown} workspace
   * @param {unknown} title
   * @param {string} extension
   * @param {unknown} id
   */
  async function destination(workspace, title, extension, id) {
    /** @type {Map<string, string>} */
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
  /**
   * @param {string} markdown
   * @param {string} notePath
   */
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
  /**
   * @param {StoredPage} page
   * @param {string} workspace
   */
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
        /** @type {{ status?: number } | undefined} */ (cause)?.status ?? 500
      );
      error.code = 'ATTACHMENT_TRANSFER_INCOMPLETE';
      throw error;
    }
  }

  /**
   * @template T
   * @param {StoredPage} page
   * @param {string} target
   * @param {(file: string, revision: string) => Promise<T>} operation
   * @returns {Promise<T>}
   */
  async function relocate(page, target, operation) {
    if (page.path === target) return operation(page.path, page.revision);
    const from = await safeFile(page.path),
      to = await safeFile(target);
    const { value: before, raw: beforeRaw } = await pathRedirectState(root);
    const intent = {
      version: 1,
      id: page.id,
      from: page.path,
      to: target,
      revision: page.revision,
    };
    const expectedJournal = `${JSON.stringify(intent, null, 2)}\n`;
    try {
      await mkdir(path.dirname(to), { recursive: true });
      await writeJson(journal, intent);
    } catch (cause) {
      const report = new ContentError(
        `尚未建立移動目的檔，原筆記未變更；復原紀錄可能已建立，請重新讀取並檢查儲存空間／權限後再操作。${cause instanceof Error ? cause.message : String(cause)}`,
        /** @type {{ status?: number } | undefined} */ (cause)?.status ?? 503
      );
      report.code = 'NOTE_MOVE_INCOMPLETE';
      report.cause = cause;
      throw report;
    }
    let created = false;
    try {
      await link(from, to);
      created = true;
      const current = await flat.read(target);
      const result = await operation(target, current.revision);
      if (hash(await readFile(from, 'utf8')) !== page.revision)
        throw new ContentError('Document changed on disk.', 409);
      const redirects = structuredClone(before.redirects);
      for (const entry of Object.values(redirects))
        if (entry.id === page.id) entry.target = target;
      delete redirects[target];
      redirects[page.path] = { id: page.id, target };
      await writeJson(
        path.join(root, '.paths.json'),
        {
          ...before,
          redirects,
        },
        {
          beforeCommit: async () => {
            if ((await pathRedirectState(root)).raw !== beforeRaw)
              throw new ContentError(
                '筆記路徑索引已變更，未覆蓋外部資料；請重讀後再操作',
                409
              );
          },
        }
      );
      await removeSynced(from);
      if ((await readFile(journal, 'utf8')) !== expectedJournal)
        throw new ContentError(
          '移動紀錄已變更，已保留目前目的檔與紀錄，請核對',
          409
        );
      await removeSynced(journal);
      return result;
    } catch (error) {
      if (!created) {
        try {
          if ((await readFile(journal, 'utf8')) !== expectedJournal)
            throw new ContentError('移動紀錄已被其他操作更換', 409);
          await removeSynced(journal);
        } catch (cause) {
          const report = new ContentError(
            `目的檔尚未建立，原筆記未變更；移動紀錄的清理未確認，請先保留並核對 .move.json。${cause instanceof Error ? cause.message : String(cause)}`,
            /** @type {{ status?: number } | undefined} */ (cause)?.status ??
              503
          );
          report.code = 'NOTE_MOVE_INCOMPLETE';
          report.cause = cause;
          throw report;
        }
        const report = new ContentError(
          `目的檔尚未建立，原筆記未變更，請核對目標與權限再操作。${error instanceof Error ? error.message : String(error)}`,
          // biome-ignore format: keeps the JSDoc cast on `error`, not the whole `??`
          /** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST'
            ? 409
            : (/** @type {{ status?: number } | undefined} */ (error)?.status ?? 503)
        );
        report.code = 'NOTE_MOVE_INCOMPLETE';
        report.cause = error;
        throw report;
      }
      let recovered;
      try {
        recovered = await recover(expectedJournal);
      } catch (cause) {
        const report = new ContentError(
          `移動／改名未全部確認，已完成的檔案與完整副本會保留；請先備份並核對來源、目的位置及 .move.json，不要盲目重送。${cause instanceof Error ? cause.message : String(cause)}`,
          /** @type {{ status?: number } | undefined} */ (cause)?.status ?? 503
        );
        report.code = 'NOTE_MOVE_INCOMPLETE';
        report.cause = cause;
        throw report;
      }
      const report = new ContentError(
        `移動／改名未獲完整確認。${!recovered ? '移動紀錄已不存在，可能已完成清理；請重新讀取目前路徑與目的版本核對。' : recovered.committed ? '目前索引已選定完整目的檔，請重讀目前版本核對。' : `已保留原路徑；目的草稿副本保留於 ${recovered.backup ?? '工作區 backups 目錄'}，請核對後再操作。`}${error instanceof Error ? error.message : String(error)}`,
        /** @type {{ status?: number } | undefined} */ (error)?.status ?? 503
      );
      report.code = 'NOTE_MOVE_INCOMPLETE';
      report.cause = error;
      throw report;
    }
  }
  /** @param {NotePayload} payload */
  async function save(payload) {
    /** @type {StoredPage | undefined} */
    let previous;
    if (payload.path) {
      try {
        previous = await readInternal(payload.path);
      } catch (error) {
        if (/** @type {{ status?: number }} */ (error).status !== 404)
          throw error;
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
    const title = Object.hasOwn(payload.frontmatter ?? {}, 'title')
      ? payload.frontmatter.title
      : previous?.frontmatter.title;
    if (title != null && typeof title !== 'string')
      throw new ContentError('Title must be a string');
    const id = previous?.id ?? payload.createId ?? randomUUID();
    const target = await destination(
      workspace,
      title,
      (previous?.path || payload.path)?.endsWith('.md') ? '.md' : '.mdx',
      id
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
    return flat.save({
      ...payload,
      createId: id,
      path: target,
      revision: undefined,
    });
  }
  /** @param {NotePayload} payload */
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
  /** @param {NotePayload[]} payloads */
  async function createMany(payloads) {
    const pages = await listInternal();
    /** @type {Map<string, string>} */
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
    /** @type {NotePayload[]} */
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
      if (title != null && typeof title !== 'string')
        throw new ContentError('Title must be a string');
      const id = payload.createId ?? randomUUID();
      const target = chooseTitlePath(workspace, title, '.mdx', occupied, id);
      occupied.set(target.normalize('NFC').toLocaleLowerCase('en-US'), '');
      await safeFile(target);
      planned.push({
        ...payload,
        createId: id,
        path: target,
        markdown: await portableMarkdown(payload.markdown, target),
      });
    }
    return flat.createMany(planned);
  }
  /**
   * @template {'move' | 'trash' | 'restore' | 'restoreOne' | 'purge'} M
   * @param {M} method
   * @param {NotePayload} payload
   * @returns {Promise<Awaited<ReturnType<ContentStore[M]>>>}
   */
  const withPage = (method, payload) =>
    serial(async () => {
      const page = await readInternal(payload.path);
      /** @type {NotePayload} */
      const next = { ...payload, path: page.path };
      if (payload.targetPath)
        next.targetPath = (await readInternal(payload.targetPath)).path;
      // TypeScript resolves `flat[method]` to the union of the five methods;
      // the result is the one that `method` names.
      return /** @type {ReturnType<ContentStore[M]>} */ (flat[method](next));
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
