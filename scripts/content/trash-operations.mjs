// @ts-check
/** @import { ContentStore, PageSummary, StoredPage } from './note-types' */
/** @import { createPublicationStore } from '../publish/publication-store.mjs' */
import { trashedWith, trashRoots } from '../../src/lib/trash-pages.mjs';
import { ContentError } from './content-errors.mjs';

/** @typedef {import('../../src/lib/trash-results').TrashTarget} TrashTarget */

/** @param {{ id: string, path: string, revision: string, title?: string, frontmatter?: Record<string, any> }} page */
const reference = (page) => ({
  id: page.id,
  path: page.path,
  title: page.title ?? page.frontmatter?.title ?? '未命名筆記',
  revision: page.revision,
});
/** @param {any} error any thrown value */
const failure = (error) => ({
  status: typeof error?.status === 'number' ? error.status : 500,
  message:
    error?.status && error?.message
      ? error.message
      : '檔案操作未完成，請重試。',
});

/**
 * File state and selected-publication state are independent, observable phases.
 *
 * @param {{ store: ContentStore, publications: Pick<ReturnType<typeof createPublicationStore>, 'manifest' | 'withdraw'> }} services
 */
export function createTrashOperations({ store, publications }) {
  /**
   * @param {any} target a request body target, checked here
   * @param {unknown} [workspaceId]
   */
  async function readTarget(target, workspaceId) {
    if (
      !target ||
      typeof target.path !== 'string' ||
      typeof target.revision !== 'string' ||
      (target.id !== undefined && typeof target.id !== 'string')
    )
      throw new ContentError('無效的回收項目。');
    const page = await store.read(target.path);
    if (
      (target.id && target.id !== page.id) ||
      (workspaceId && page.workspaceId !== workspaceId)
    )
      throw new ContentError('頁面身分或工作區已變更，請重新檢查。', 409);
    if (target.revision !== page.revision)
      throw new ContentError('這一頁已在別處變更，請重新整理後再試。', 409);
    return page;
  }
  /**
   * @param {string[]} ids
   * @param {unknown} expected the reviewed snapshots, when a review was shown
   */
  async function withdraw(ids, expected) {
    /** @type {string[]} */
    const withdrawn = [],
      /** @type {{ id: string, status: number, message: string }[]} */
      failed = [];
    let manifest;
    try {
      manifest = await publications.manifest();
      if (
        !manifest?.entries ||
        typeof manifest.entries !== 'object' ||
        Array.isArray(manifest.entries)
      )
        throw new ContentError(
          '公開快照紀錄無法讀取，請先修復紀錄再重試。',
          409
        );
    } catch (error) {
      return {
        ok: false,
        withdrawn,
        failed: ids.map((id) => ({ id, ...failure(error) })),
      };
    }
    for (const id of ids) {
      const entry = manifest.entries[id];
      if (
        expected !== undefined &&
        (!Array.isArray(expected) ||
          !expected.some(
            (item) =>
              item.id === id && item.snapshot === (entry?.snapshot ?? null)
          ))
      ) {
        failed.push({
          id,
          status: 409,
          message: '確認後公開快照已變更，請重新檢查。',
        });
        continue;
      }
      if (!entry) continue;
      try {
        await publications.withdraw(id, entry.snapshot);
        withdrawn.push(id);
      } catch (error) {
        failed.push({ id, ...failure(error) });
      }
    }
    return { ok: failed.length === 0, withdrawn, failed };
  }
  /** @param {TrashTarget} target @returns {Promise<import('../../src/lib/trash-results').TrashMoveResult>} */
  async function move(target) {
    const original = await readTarget(target);
    let saved, localError;
    try {
      saved = await store.trash({
        path: original.path,
        revision: original.revision,
        expectedGroup: target.review?.pages,
      });
    } catch (error) {
      localError = error;
    }
    const pages = await store.list();
    const current = pages.find((page) => page.id === original.id);
    const local = pages.filter(
      (page) =>
        page.workspaceId === original.workspaceId &&
        page.deletedAt &&
        (page.id === original.id ||
          page.frontmatter?.deletedWith === original.id)
    );
    if (localError && !local.length) throw localError;
    const publicationWithdrawal = await withdraw(
      local.map((page) => page.id),
      target.review?.snapshots
    );
    /** @type {StoredPage & { trashed?: string[] }} */
    const post = saved ?? (await store.read(current?.path ?? original.path));
    const { trashed: _newlyTrashed, ...detail } = post;
    return {
      post: detail,
      trashed: local.length,
      localComplete: !localError && Boolean(current?.deletedAt),
      localIds: local.map((page) => page.id),
      ...(localError ? { localError: failure(localError) } : {}),
      publicationWithdrawal,
      ok:
        !localError && Boolean(current?.deletedAt) && publicationWithdrawal.ok,
    };
  }
  /** @param {TrashTarget} target @param {string} [workspaceId] @returns {Promise<import('../../src/lib/trash-results').PurgeResult>} */
  async function purge(target, workspaceId) {
    let page;
    try {
      page = await readTarget(target, workspaceId);
    } catch (error) {
      if (/** @type {{ status?: number }} */ (error).status === 404)
        return {
          ...target,
          ok: true,
          state: 'absent',
          purgedIds: [],
          retryTargets: [],
          message: '檔案已不存在。',
        };
      return {
        ...target,
        ok: false,
        state: 'failed',
        ...failure(error),
        purgedIds: [],
        retryTargets: [target],
      };
    }
    if (!page.frontmatter.deletedAt)
      return {
        ...reference(page),
        ok: false,
        state: 'failed',
        status: 409,
        message: '此頁已不在垃圾桶，請重新檢查。',
        purgedIds: [],
        retryTargets: [],
      };
    const group = [page, ...trashedWith(await store.list(), page)];
    const publicationWithdrawal = await withdraw(
      group.map((item) => item.id),
      target.review?.snapshots
    );
    if (!publicationWithdrawal.ok)
      return {
        ...reference(page),
        ok: false,
        state: 'withdrawal-failed',
        message: '公開快照尚未全部撤回，檔案仍保留。',
        publicationWithdrawal,
        purgedIds: [],
        retryTargets: [reference(page)],
      };
    try {
      const purgedIds = await store.purge({
        path: page.path,
        revision: page.revision,
        expectedGroup: target.review?.pages,
      });
      return {
        ...reference(page),
        ok: true,
        state: 'deleted',
        message: `已永久刪除 ${purgedIds.length} 個頁面。`,
        purgedIds,
        retryTargets: [],
        publicationWithdrawal,
      };
    } catch (error) {
      let remaining;
      try {
        const current = new Map(
          (await store.list()).map((item) => [item.id, item])
        );
        remaining = group.flatMap((item) =>
          current.has(item.id)
            ? [/** @type {PageSummary} */ (current.get(item.id))]
            : []
        );
      } catch {
        return {
          ...reference(page),
          ok: false,
          state: 'unconfirmed',
          ...failure(error),
          message: '無法確認刪除結果，請重新載入後檢查。',
          purgedIds: [],
          retryTargets: group.map(reference),
          publicationWithdrawal,
        };
      }
      const retained = new Set(remaining.map((item) => item.id));
      const purgedIds = group
        .filter((item) => !retained.has(item.id))
        .map((item) => item.id);
      return {
        ...reference(page),
        ok: false,
        state: 'partial',
        ...failure(error),
        purgedIds,
        retryTargets: trashRoots(remaining).map(reference),
        publicationWithdrawal,
      };
    }
  }
  /** @param {{workspaceId:string,targets?:TrashTarget[]}} payload @returns {Promise<import('../../src/lib/trash-results').EmptyTrashResult>} */
  async function empty({ workspaceId, targets }, performPurge = purge) {
    const candidates =
      targets === undefined
        ? trashRoots(
            (await store.list()).filter(
              (page) => page.workspaceId === workspaceId
            )
          ).map(reference)
        : targets;
    if (
      !Array.isArray(candidates) ||
      candidates.some(
        (item) =>
          !item ||
          typeof item.id !== 'string' ||
          !item.id.trim() ||
          typeof item.path !== 'string' ||
          typeof item.revision !== 'string'
      )
    )
      throw new ContentError('無效的回收項目清單。');
    const results = [],
      removed = new Set();
    const unique = new Map();
    for (const target of candidates) {
      const previous = unique.get(target.id);
      if (
        previous &&
        (previous.path !== target.path || previous.revision !== target.revision)
      )
        throw new ContentError('重複頁面的版本或路徑不一致，請重新檢查。');
      unique.set(target.id, target);
    }
    for (const target of unique.values()) {
      if (removed.has(target.id)) {
        results.push({
          ...target,
          ok: true,
          state: 'included',
          message: '已隨同一回收群組處理。',
          purgedIds: [],
          retryTargets: [],
        });
        continue;
      }
      const result = await performPurge(target, workspaceId);
      results.push(result);
      for (const id of result.purgedIds) removed.add(id);
    }
    return {
      ok: results.every((item) => item.ok),
      purged: removed.size,
      results,
    };
  }
  return { move, purge, empty };
}
