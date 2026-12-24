// @ts-check
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
} from 'node:fs/promises';
import path from 'node:path';
import {
  matchesTrashGroup,
  trashedWith,
  trashRoots,
} from '../../src/lib/trash-pages.mjs';
import { ContentError } from './content-errors.mjs';

/**
 * @import { ContentStore, PageSummary } from './note-types.d.ts'
 * @import { createPublicationStore } from '../publish/publication-store.mjs'
 * @import { createTrashOperations } from './trash-operations.mjs'
 * @import { PurgeResult, TrashMoveResult, TrashTarget } from '../../src/lib/trash-results.ts'
 */

/**
 * @typedef {Pick<ReturnType<typeof createPublicationStore>, 'manifest' | 'withdraw'>} TrashPublications
 * @typedef {Awaited<ReturnType<TrashPublications['manifest']>>} TrashManifest
 * @typedef {{ id: string, path: string, revision: string, title?: string, expectedRevision?: string }} RecordTarget
 * @typedef {{
 *   version: number,
 *   id: string,
 *   kind: 'move' | 'purge' | 'restore',
 *   rootId: string,
 *   workspaceId: string,
 *   targets: RecordTarget[],
 *   startedAt: string,
 *   state: string,
 *   localIds?: string[],
 *   lastError?: string,
 *   updatedAt?: string,
 * }} TrashRecord
 * @typedef {{ id: string, workspaceId: string, deletedAt?: unknown }} GroupRoot
 * @typedef {{ id: unknown, revision: unknown, workspaceId: unknown }} RecordRequest
 */

/**
 * @param {{ id: string, path: string, revision: string, title?: string, frontmatter?: Record<string, any> }} page
 * @returns {RecordTarget}
 */
const ref = (page) => ({
  id: page.id,
  path: page.path,
  revision: page.revision,
  title: page.title ?? page.frontmatter?.title ?? '未命名筆記',
});
/** @param {unknown} value */
const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** @param {unknown} id */
const validId = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
/** @param {unknown} error */
const safeError = (error) =>
  error instanceof ContentError
    ? error.message
    : '操作中斷或檔案無法寫入，請檢查後重試。';

/**
 * Private intent journal. Reads reconcile facts; they never resume file mutations.
 *
 * @param {{
 *   directory: string,
 *   store: ContentStore,
 *   publications: TrashPublications,
 *   operations: ReturnType<typeof createTrashOperations>,
 * }} services
 */
export function createTrashRecovery({
  directory,
  store,
  publications,
  operations,
}) {
  const root = path.resolve(directory);
  const inFlight = new Set();
  async function ensure() {
    await mkdir(root, { recursive: true, mode: 0o700 });
    if ((await realpath(root)) !== root)
      throw new ContentError('回收操作紀錄路徑無效。', 409);
  }
  /** @param {TrashRecord} record */
  async function write(record) {
    await ensure();
    const temp = path.join(root, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temp, 'wx', 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(record, null, 2)}\n`);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temp, path.join(root, `${record.id}.json`));
      const directoryHandle = await open(root, 'r');
      try {
        await directoryHandle.sync();
      } finally {
        await directoryHandle.close();
      }
    } finally {
      await rm(temp, { force: true });
    }
  }
  /**
   * @param {unknown} id
   * @returns {Promise<TrashRecord>}
   */
  async function read(id) {
    if (!validId(id)) throw new ContentError('無效的操作 ID。');
    const file = path.join(root, `${id}.json`);
    if ((await realpath(file)) !== file)
      throw new ContentError('回收操作紀錄路徑無效。', 409);
    const record = JSON.parse(await readFile(file, 'utf8'));
    if (
      record.version !== 1 ||
      record.id !== id ||
      !['move', 'purge', 'restore'].includes(record.kind) ||
      typeof record.workspaceId !== 'string' ||
      typeof record.startedAt !== 'string' ||
      !Number.isFinite(Date.parse(record.startedAt)) ||
      (record.localIds !== undefined &&
        (!Array.isArray(record.localIds) ||
          record.localIds.some(
            (/** @type {unknown} */ id) => typeof id !== 'string'
          ))) ||
      !Array.isArray(record.targets) ||
      !record.targets.length ||
      record.targets.some(
        (/** @type {any} */ item) =>
          !item ||
          typeof item.id !== 'string' ||
          typeof item.path !== 'string' ||
          typeof item.revision !== 'string' ||
          (item.expectedRevision !== undefined &&
            !/^[a-f0-9]{64}$/.test(item.expectedRevision)) ||
          (item.title !== undefined && typeof item.title !== 'string')
      ) ||
      !record.targets.some(
        (/** @type {any} */ item) => item.id === record.rootId
      ) ||
      !['running', 'incomplete', 'completed', 'dismissed'].includes(
        record.state
      )
    )
      throw new ContentError('回收操作紀錄格式不相容，請先檢查紀錄。', 409);
    return record;
  }
  /**
   * @param {PageSummary[]} pages
   * @param {GroupRoot} page
   */
  function moveGroup(pages, page) {
    const ids = new Set([page.id]);
    if (!page.deletedAt) {
      let changed = true;
      while (changed) {
        changed = false;
        for (const item of pages)
          if (
            item.workspaceId === page.workspaceId &&
            !ids.has(item.id) &&
            ids.has(item.parentId)
          ) {
            ids.add(item.id);
            changed = true;
          }
      }
    }
    return pages.filter(
      (item) =>
        item.workspaceId === page.workspaceId &&
        ((ids.has(item.id) && (!item.deletedAt || item.id === page.id)) ||
          (item.deletedAt && item.frontmatter?.deletedWith === page.id))
    );
  }
  /**
   * @overload
   * @param {'move'} kind
   * @param {TrashTarget} target
   * @param {string} [workspaceId]
   * @returns {Promise<TrashMoveResult>}
   */
  /**
   * @overload
   * @param {'purge'} kind
   * @param {TrashTarget} target
   * @param {string} [workspaceId]
   * @returns {Promise<PurgeResult>}
   */
  /**
   * @param {'move' | 'purge'} kind
   * @param {TrashTarget} target
   * @param {string} [workspaceId]
   * @returns {Promise<TrashMoveResult | PurgeResult>}
   */
  async function track(kind, target, workspaceId) {
    // Validate the root before recording an intent; no mutation has happened yet.
    const detail = await store.read(target.path);
    const page = { ...detail, deletedAt: detail.frontmatter.deletedAt };
    if (
      target.revision !== page.revision ||
      (target.id && target.id !== page.id) ||
      (workspaceId && page.workspaceId !== workspaceId)
    )
      throw new ContentError('頁面版本、身分或工作區已變更，請重新檢查。', 409);
    if (kind === 'purge' && !page.frontmatter.deletedAt)
      return operations.purge(target, workspaceId);
    const pages = await store.list();
    const group =
      kind === 'move'
        ? moveGroup(pages, page)
        : [page, ...trashedWith(pages, page)];
    if (
      target.review !== undefined &&
      !matchesTrashGroup(group, target.review.pages)
    )
      throw new ContentError('確認後子頁已變更，請重新檢查。', 409);
    /** @type {TrashRecord} */
    const record = {
      version: 1,
      id: randomUUID(),
      kind,
      rootId: page.id,
      workspaceId: page.workspaceId,
      targets: group.map(ref),
      startedAt: new Date().toISOString(),
      state: 'running',
    };
    inFlight.add(record.id);
    try {
      await write(record);
    } catch (error) {
      inFlight.delete(record.id);
      throw error;
    } // A failed intent write prevents the destructive operation.
    try {
      const result =
        kind === 'move'
          ? await operations.move(target)
          : await operations.purge(target, workspaceId);
      await write({
        ...record,
        state: result.ok ? 'completed' : 'incomplete',
        // Only a move result lists local ids.
        localIds:
          /** @type {{ localIds?: string[] }} */ (result).localIds ?? [],
        lastError: result.ok
          ? undefined
          : '部分操作未完成，請檢查目前檔案及公開快照。',
        updatedAt: new Date().toISOString(),
      });
      return result;
    } catch (error) {
      await write({
        ...record,
        state: 'incomplete',
        lastError: safeError(error),
        updatedAt: new Date().toISOString(),
      });
      throw error;
    } finally {
      inFlight.delete(record.id);
    }
  }
  /**
   * @param {TrashRecord} record
   * @param {PageSummary[]} pages
   * @param {TrashManifest} manifest
   */
  async function inspect(record, pages, manifest) {
    if (record.kind === 'restore') return inspectRestore(record, pages);
    const ids = new Set(record.targets.map((item) => item.id));
    const current = pages.filter((item) => ids.has(item.id));
    const foreign = current.some(
      (item) => item.workspaceId !== record.workspaceId
    );
    const selected = record.targets
      .filter((item) => manifest.entries[item.id])
      .map((item) => ({
        id: item.id,
        snapshot: manifest.entries[item.id].snapshot,
      }));
    const remaining = current.filter(
      (item) => record.kind === 'purge' || !item.deletedAt
    );
    const complete =
      !foreign && remaining.length === 0 && selected.length === 0;
    const original = new Map(record.targets.map((item) => [item.id, item]));
    const changedLive = current.some(
      (item) =>
        !item.deletedAt &&
        // current holds only pages whose ids come from record.targets.
        item.revision !==
          /** @type {RecordTarget} */ (original.get(item.id)).revision
    );
    const rootPage = current.find((item) => item.id === record.rootId);
    const expanded =
      rootPage &&
      (record.kind === 'move'
        ? moveGroup(pages, rootPage)
        : [rootPage, ...trashedWith(pages, rootPage)]
      ).some((item) => !ids.has(item.id));
    const blocked =
      current.some(
        (item) => !item.deletedAt && record.localIds?.includes(item.id)
      ) ||
      foreign ||
      changedLive ||
      expanded ||
      (record.kind === 'purge' && current.some((item) => !item.deletedAt)) ||
      (record.kind === 'move' &&
        remaining.length > 0 &&
        (!rootPage || rootPage.deletedAt));
    const revision = digest({
      record,
      pages: pages
        .filter(
          (item) => item.workspaceId === record.workspaceId || ids.has(item.id)
        )
        .map((item) => ({
          ...ref(item),
          deletedAt: item.deletedAt,
          parentId: item.parentId,
          deletedWith: item.frontmatter?.deletedWith,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      selected,
    });
    return {
      id: record.id,
      kind: record.kind,
      workspaceId: record.workspaceId,
      startedAt: record.startedAt,
      title:
        record.targets.find((item) => item.id === record.rootId)?.title ??
        '未命名筆記',
      revision,
      complete,
      busy: inFlight.has(record.id),
      canRetry: !complete && !blocked && !inFlight.has(record.id),
      message: blocked
        ? '頁面已還原、修改、移動或加入新子頁；請開啟檢查後另行操作，這筆紀錄不會自動套用。'
        : (record.lastError ?? '上次操作未確認完成，請檢查目前狀態。'),
      local: {
        total: record.targets.length,
        missing: record.targets.length - current.length,
        trashed: current.filter((item) => item.deletedAt).length,
        live: current.filter((item) => !item.deletedAt).length,
      },
      publications: selected.length,
      pages: record.targets.map((item) => {
        const now = current.find((page) => page.id === item.id);
        return {
          id: item.id,
          title: now?.title ?? item.title,
          path: now?.path ?? item.path,
          state: !now
            ? 'missing'
            : now.workspaceId !== record.workspaceId
              ? 'moved'
              : now.deletedAt
                ? 'trashed'
                : 'live',
        };
      }),
    };
  }
  /**
   * @param {TrashRecord} record
   * @param {PageSummary[]} pages
   */
  function inspectRestore(record, pages) {
    const results = record.targets.map((target) => {
      const matches = pages.filter((page) => page.id === target.id);
      const page = matches.length === 1 ? matches[0] : undefined;
      const state =
        matches.length > 1
          ? 'changed'
          : !page
            ? 'missing'
            : page.workspaceId !== record.workspaceId
              ? 'moved'
              : !page.deletedAt && page.revision === target.expectedRevision
                ? 'restored'
                : page.deletedAt && page.revision === target.revision
                  ? 'pending'
                  : 'changed';
      return {
        id: target.id,
        title: page?.title ?? target.title,
        path: page?.path ?? target.path,
        state,
      };
    });
    const complete = results.every((page) => page.state === 'restored');
    const blocked = results.some(
      (page) => !['restored', 'pending'].includes(page.state)
    );
    const ids = new Set(record.targets.map((target) => target.id));
    return {
      id: record.id,
      kind: 'restore',
      workspaceId: record.workspaceId,
      title:
        record.targets.find((target) => target.id === record.rootId)?.title ??
        '未命名筆記',
      startedAt: record.startedAt,
      revision: digest({
        record,
        pages: pages
          .filter((page) => ids.has(page.id))
          .map((page) => ({
            ...ref(page),
            workspaceId: page.workspaceId,
            deletedAt: page.deletedAt,
          }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      }),
      complete,
      busy: inFlight.has(record.id),
      canRetry: !complete && !blocked && !inFlight.has(record.id),
      message: blocked
        ? '原範圍內有頁面已修改、遺失、移動或 ID 重複；請逐頁檢查，不會覆寫或重建來源。'
        : complete
          ? '還原已完成。'
          : (record.lastError ?? '還原尚未全部完成，請檢查後繼續。'),
      local: {
        total: results.length,
        missing: results.filter((page) => page.state === 'missing').length,
        trashed: results.filter(
          (page) =>
            ['pending', 'changed'].includes(page.state) &&
            pages.some((now) => now.id === page.id && now.deletedAt)
        ).length,
        live: results.filter((page) =>
          pages.some((now) => now.id === page.id && !now.deletedAt)
        ).length,
      },
      publications: 0,
      pages: results,
    };
  }
  /** @param {TrashRecord} record */
  async function runRestore(record) {
    let lastError;
    try {
      for (;;) {
        const pages = await store.list();
        const status = inspectRestore(record, pages);
        if (status.complete) break;
        if (
          status.pages.some(
            (page) => !['restored', 'pending'].includes(page.state)
          )
        )
          throw new ContentError(status.message, 409);
        const pendingIds = new Set(
          status.pages
            .filter((page) => page.state === 'pending')
            .map((page) => page.id)
        );
        const pending = pages.filter((page) => pendingIds.has(page.id));
        const next =
          pending.find((page) => page.id === record.rootId) ??
          pending.find((page) => !pendingIds.has(page.parentId)) ??
          pending[0];
        await store.restoreOne({
          ...ref(next),
          workspaceId: record.workspaceId,
          /** @param {{ id: string, path: string, revision: string, workspaceId: string }} candidate the content store's write confirmation */
          prepareWrite: async (candidate) => {
            if (
              candidate.id !== next.id ||
              candidate.workspaceId !== record.workspaceId
            )
              throw new ContentError('還原目標身分已變更。', 409);
            // next is a pending page, so its id is one of record.targets.
            const target = /** @type {RecordTarget} */ (
              record.targets.find((item) => item.id === next.id)
            );
            target.expectedRevision = candidate.revision;
            await write(record);
          },
        });
      }
    } catch (error) {
      lastError = safeError(error);
    }
    const pages = await store.list();
    const item = inspectRestore(record, pages);
    record.state = item.complete ? 'completed' : 'incomplete';
    record.lastError = item.complete ? undefined : lastError;
    record.updatedAt = new Date().toISOString();
    await write(record);
    const rootPage = pages.find((page) => page.id === record.rootId);
    return {
      kind: 'restore-operation-v1',
      ok: item.complete,
      operationId: record.id,
      restored: item.pages.filter((page) => page.state === 'restored').length,
      total: record.targets.length,
      results: item.pages,
      message: item.complete
        ? `已還原「${item.title}」${record.targets.length > 1 ? `與 ${record.targets.length - 1} 個子頁面` : ''}`
        : `已確認還原 ${item.pages.filter((page) => page.state === 'restored').length}／${record.targets.length} 頁；${lastError ?? item.message} 可在待處理操作中檢查。`,
      ...(rootPage ? { post: await store.read(rootPage.path) } : {}),
    };
  }
  /** @param {TrashTarget & { workspaceId?: string }} target */
  async function restore(target) {
    const detail = await store.read(target.path);
    if (
      detail.revision !== target.revision ||
      (target.id && detail.id !== target.id) ||
      (target.workspaceId && detail.workspaceId !== target.workspaceId) ||
      !detail.frontmatter.deletedAt
    )
      throw new ContentError('還原來源已變更，請重新整理後再試。', 409);
    const pages = await store.list();
    const page = { ...detail, deletedAt: detail.frontmatter.deletedAt };
    /** @type {TrashRecord} */
    const record = {
      version: 1,
      id: randomUUID(),
      kind: 'restore',
      rootId: page.id,
      workspaceId: page.workspaceId,
      targets: [page, ...trashedWith(pages, page)].map(ref),
      startedAt: new Date().toISOString(),
      state: 'running',
    };
    inFlight.add(record.id);
    try {
      await write(record);
      return await runRestore(record);
    } finally {
      inFlight.delete(record.id);
    }
  }
  async function facts() {
    const [pages, manifest] = await Promise.all([
      store.list(),
      publications.manifest(),
    ]);
    if (
      !manifest?.entries ||
      typeof manifest.entries !== 'object' ||
      Array.isArray(manifest.entries)
    )
      throw new ContentError('公開快照紀錄無法讀取，請先修復。', 409);
    return { pages, manifest };
  }
  /** @param {string | null} workspaceId */
  async function list(workspaceId) {
    let files;
    try {
      files = await readdir(root);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        return [];
      throw error;
    }
    if ((await realpath(root)) !== root)
      throw new ContentError('回收操作紀錄路徑無效。', 409);
    const { pages, manifest } = await facts();
    const items = [];
    for (const file of files
      .filter((file) => /^[a-f0-9-]{36}\.json$/.test(file))
      .sort()) {
      const record = await read(file.slice(0, -5));
      if (
        record.workspaceId !== workspaceId ||
        ['completed', 'dismissed'].includes(record.state)
      )
        continue;
      const item = await inspect(record, pages, manifest);
      if (!item.complete) items.push(item);
    }
    return items.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  /** @param {RecordRequest} request */
  async function checked({ id, revision, workspaceId }) {
    const record = await read(id);
    if (record.workspaceId !== workspaceId)
      throw new ContentError('這筆操作屬於其他工作區。', 409);
    if (['completed', 'dismissed'].includes(record.state))
      throw new ContentError('這筆操作已結束，請重新整理。', 409);
    const { pages, manifest } = await facts();
    const item = await inspect(record, pages, manifest);
    if (inFlight.has(id) || item.revision !== revision)
      throw new ContentError('檔案或公開快照已變更，請重新檢查後再確認。', 409);
    return { record, item, pages };
  }
  /** @param {RecordRequest} payload */
  async function retry(payload) {
    const { record, item, pages } = await checked(payload);
    // checked() reads asynchronously; another retry may acquire this operation
    // between its final check and this continuation. Check and acquire together.
    if (inFlight.has(record.id))
      throw new ContentError('這筆操作仍在執行，請稍候再檢查。', 409);
    if (!item.canRetry)
      throw new ContentError(
        item.complete ? '目前狀態已完成，請重新整理。' : item.message,
        409
      );
    inFlight.add(record.id);
    try {
      if (record.kind === 'restore') return await runRestore(record);
      const ids = new Set(record.targets.map((item) => item.id));
      const current = pages.filter((page) => ids.has(page.id));
      const rootPage = current.find((page) => page.id === record.rootId);
      if (record.kind === 'move' && rootPage && !rootPage.deletedAt)
        await operations.move(ref(rootPage));
      if (record.kind === 'purge')
        for (const page of trashRoots(current))
          await operations.purge(ref(page), record.workspaceId);
      // The root may already be missing after an interrupted permanent deletion.
      const latest = await facts();
      const live = new Set(
        latest.pages.filter((page) => !page.deletedAt).map((page) => page.id)
      );
      for (const target of record.targets) {
        const entry = latest.manifest.entries[target.id];
        if (entry && !live.has(target.id))
          await publications.withdraw(target.id, entry.snapshot);
      }
      const after = await facts();
      const result = await inspect(record, after.pages, after.manifest);
      await write({
        ...record,
        state: result.complete ? 'completed' : 'incomplete',
        lastError: result.complete
          ? undefined
          : '操作仍有未完成項目，請檢查後重試。',
        updatedAt: new Date().toISOString(),
      });
      return {
        ok: result.complete,
        message: result.complete
          ? '這筆操作已完成。線上站點仍需部署。'
          : '仍有未完成項目，請檢查目前狀態。',
      };
    } catch (error) {
      await write({
        ...record,
        state: 'incomplete',
        lastError: safeError(error),
        updatedAt: new Date().toISOString(),
      });
      throw error;
    } finally {
      inFlight.delete(record.id);
    }
  }
  /** @param {RecordRequest} payload */
  async function dismiss(payload) {
    const { record } = await checked(payload);
    await write({
      ...record,
      state: 'dismissed',
      updatedAt: new Date().toISOString(),
    });
    return { ok: true, message: '已隱藏操作紀錄；檔案及公開快照沒有變更。' };
  }
  /** @param {TrashTarget} target */
  const move = (target) => track('move', target);
  /**
   * @param {TrashTarget} target
   * @param {string} [workspaceId]
   * @returns {Promise<PurgeResult>}
   */
  const purge = async (target, workspaceId) => {
    try {
      await store.read(target.path);
    } catch (error) {
      if (
        /** @type {{ status?: number } | undefined} */ (error)?.status === 404
      )
        return operations.purge(target, workspaceId);
    }
    try {
      return await track('purge', target, workspaceId);
    } catch (error) {
      return {
        ...target,
        ok: false,
        state: 'unconfirmed',
        status:
          /** @type {{ status?: number } | undefined} */ (error)?.status ?? 500,
        message: safeError(error),
        purgedIds: [],
        retryTargets: [target],
      };
    }
  };
  return {
    move,
    restore,
    purge,
    empty: (
      /** @type {{ workspaceId: string, targets?: TrashTarget[] }} */ payload
    ) => operations.empty(payload, purge),
    list,
    retry,
    dismiss,
  };
}
