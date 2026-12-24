// @ts-check
/** @import { ContentStore, PageSummary } from './note-types' */
/** @import { createPublicationStore } from '../publish/publication-store.mjs' */
import { createHash } from 'node:crypto';
import {
  liveTrashDescendants,
  trashedWith,
} from '../../src/lib/trash-pages.mjs';
import { ContentError } from './content-errors.mjs';

const ref = (/** @type {PageSummary} */ page) => ({
  id: page.id,
  path: page.path,
  revision: page.revision,
  title: page.title ?? page.frontmatter.title ?? '未命名筆記',
  workspaceId: page.workspaceId,
});

/**
 * A read-only, server-derived review. Unknown body fields never enter the dialog.
 *
 * @param {{ store: ContentStore, publications: Pick<ReturnType<typeof createPublicationStore>, 'manifest'> }} services
 */
export function createTrashReview({ store, publications }) {
  /**
   * @param {{ kind: any, targets: any, workspaceId?: any }} request
   *   request body fields, validated here
   */
  async function prepare({ kind, targets, workspaceId }) {
    if (
      !['move', 'purge'].includes(kind) ||
      !Array.isArray(targets) ||
      !targets.length
    )
      throw new ContentError('無效的回收確認清單。');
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
    const groups = [];
    const seen = new Set();
    for (const target of targets) {
      if (
        !target ||
        typeof target.id !== 'string' ||
        typeof target.path !== 'string' ||
        typeof target.revision !== 'string'
      )
        throw new ContentError('無效的回收確認目標。');
      if (seen.has(target.id)) throw new ContentError('確認清單含重複頁面。');
      seen.add(target.id);
      let post;
      try {
        post = await store.read(target.path);
      } catch (error) {
        const scope = workspaceId ?? target.workspaceId;
        if (
          kind !== 'purge' ||
          /** @type {{ status?: number }} */ (error).status !== 404 ||
          typeof scope !== 'string'
        )
          throw error;
        if (manifest.entries[target.id])
          throw new ContentError(
            '檔案已不存在，但仍有選定公開快照；請先檢查發布紀錄。',
            409
          );
        const missingTarget = {
          id: target.id,
          path: target.path,
          revision: target.revision,
          title: typeof target.title === 'string' ? target.title : target.path,
          workspaceId: scope,
        };
        groups.push({
          target: missingTarget,
          pages: [],
          missing: true,
          revision: createHash('sha256')
            .update(
              JSON.stringify({ kind, target: missingTarget, missing: true })
            )
            .digest('hex'),
        });
        continue;
      }
      if (
        post.id !== target.id ||
        post.revision !== target.revision ||
        (workspaceId && post.workspaceId !== workspaceId) ||
        (target.workspaceId && post.workspaceId !== target.workspaceId)
      )
        throw new ContentError(
          '頁面版本、身分或工作區已變更，請重新檢查。',
          409
        );
      const root = pages.find(
        (page) => page.id === post.id && page.path === post.path
      );
      if (!root || root.revision !== post.revision)
        throw new ContentError('頁面已變更，請重新檢查。', 409);
      if (kind === 'purge' && !root.deletedAt)
        throw new ContentError('此頁已不在垃圾桶，請重新檢查。', 409);
      const group = new Map(
        [
          root,
          ...(kind === 'move' && !root.deletedAt
            ? liveTrashDescendants(pages, root)
            : []),
          ...trashedWith(pages, root),
        ].map((page) => [page.id, page])
      );
      const entries = [...group.values()].map((page) => ({
        ...ref(page),
        parentTitle:
          pages.find(
            (parent) =>
              parent.id === page.parentId &&
              parent.workspaceId === page.workspaceId
          )?.title ?? '',
        snapshot: manifest.entries[page.id]?.snapshot ?? null,
      }));
      const revision = createHash('sha256')
        .update(
          JSON.stringify({
            kind,
            target: ref(root),
            pages: [...entries].sort((a, b) => a.id.localeCompare(b.id)),
          })
        )
        .digest('hex');
      groups.push({ target: ref(root), pages: entries, revision });
    }
    return { kind, groups };
  }
  /**
   * @param {string} kind
   * @param {any} target a request body target, validated by prepare
   * @param {unknown} [workspaceId]
   */
  async function guard(kind, target, workspaceId) {
    if (target.review === undefined) return; // Legacy/API callers still use root revision checks.
    const {
      groups: [current],
    } = await prepare({ kind, targets: [target], workspaceId });
    if (
      target.review?.revision !== current.revision ||
      JSON.stringify(target.review.pages) !==
        JSON.stringify(
          current.pages.map(({ id, revision }) => ({ id, revision }))
        ) ||
      JSON.stringify(target.review.snapshots) !==
        JSON.stringify(
          current.pages.map(({ id, snapshot }) => ({ id, snapshot }))
        )
    )
      throw new ContentError(
        '確認後子頁或公開快照已變更，請重新檢查受影響頁面。',
        409
      );
  }
  return { prepare, guard };
}
