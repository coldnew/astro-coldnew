// @ts-check
/** @import { ContentStore, StoredPage } from './note-types' */
import { createFileOperationReceipts } from './file-operation-receipts.mjs';

/**
 * Keep existing database journal keys and callers compatible.
 *
 * @param {{ directory: string, store: ContentStore }} options
 */
export function createDatabaseOperations(options) {
  return createFileOperationReceipts({
    ...options,
    ownerKey: 'databaseId',
    noun: '資料庫',
    codePrefix: 'DATABASE_OPERATION',
    /**
     * @param {StoredPage} database
     * @param {StoredPage[]} pages
     * @param {unknown} [relatedId]
     */
    scope: (database, pages, relatedId) => {
      const ids = new Set(
        [
          database.id,
          relatedId,
          ...(database.frontmatter.database?.properties ?? []).map(
            (/** @type {{ database?: unknown }} */ property) =>
              property.database
          ),
        ].filter((id) => typeof id === 'string' && id)
      );
      return pages
        .filter(
          (page) =>
            page.workspaceId === database.workspaceId &&
            (ids.has(page.id) || ids.has(page.frontmatter.parentId))
        )
        .map((page) => ({
          id: page.id,
          path: page.path,
          revision: page.revision,
          workspaceId: page.workspaceId,
        }));
    },
  });
}
