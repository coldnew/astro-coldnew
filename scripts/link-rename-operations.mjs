// @ts-check
/** @import { atomicJson } from './atomic-json.mjs' */
/** @import { ContentStore, NotePayload, PageSummary, StoredPage } from './note-types' */
import { ContentError } from './content-errors.mjs';
import { createFileOperationReceipts } from './file-operation-receipts.mjs';
import { retitleLinks } from './link-titles.mjs';

/** @param {{ id: string, path: string, revision: string, workspaceId: string }} page */
const reference = (page) => ({
  id: page.id,
  path: page.path,
  revision: page.revision,
  workspaceId: page.workspaceId,
});

/**
 * Preserve the original rename scope before the primary page can change.
 *
 * @param {{
 *   directory: string,
 *   store: ContentStore,
 *   checkpoint: (page: StoredPage) => Promise<unknown>,
 *   writeJson?: typeof atomicJson,
 * }} services
 */
export function createLinkRenameOperations({
  directory,
  store,
  checkpoint,
  writeJson,
}) {
  const receipts = createFileOperationReceipts({
    directory,
    store,
    writeJson,
    ownerKey: 'pageId',
    noun: '筆記',
    codePrefix: 'LINK_RENAME',
    scope: (
      _owner,
      _pages,
      /** @type {{ previous: StoredPage, targets: { page: PageSummary }[] }} */ plan
    ) => [
      reference(plan.previous),
      ...plan.targets.map(({ page }) => reference(page)),
    ],
  });
  /**
   * @param {NotePayload} payload
   * @param {StoredPage | null} previous
   */
  async function save(payload, previous) {
    const oldTitle = previous?.frontmatter.title;
    const newTitle = payload.frontmatter?.title ?? oldTitle;
    if (!oldTitle || typeof newTitle !== 'string' || oldTitle === newTitle)
      return { post: await store.save(payload), retitledLinks: 0 };
    /** @type {{ page: PageSummary, markdown: string }[]} */
    const targets = [];
    for (const page of await store.list()) {
      if (page.id === previous.id || page.deletedAt) continue;
      const markdown = retitleLinks(
        page.markdown,
        page.path.endsWith('.md') ? 'md' : 'mdx',
        previous.id,
        oldTitle,
        newTitle
      );
      if (markdown !== null) targets.push({ page, markdown });
    }
    if (!targets.length)
      return { post: await store.save(payload), retitledLinks: 0 };
    /** @type {StoredPage | undefined} */
    let saved;
    let updated = 0;
    try {
      await receipts.run(
        previous.id,
        `連結文字：${oldTitle} → ${newTitle}`,
        async () => {
          // receipts.save resolves to what the save callback returned.
          saved = /** @type {StoredPage} */ (
            await receipts.save(
              (/** @type {NotePayload} */ value) => store.save(value),
              payload
            )
          );
          for (const target of targets) {
            const current = await store.read(saved.path);
            if (
              current.id !== saved.id ||
              current.workspaceId !== saved.workspaceId ||
              current.revision !== saved.revision
            )
              throw new ContentError(
                '改名主頁已再度變更，未繼續套用舊標題。',
                409
              );
            await checkpoint(target.page);
            await receipts.save(
              (/** @type {NotePayload} */ value) => store.save(value),
              {
                path: target.page.path,
                revision: target.page.revision,
                frontmatter: {},
                markdown: target.markdown,
              }
            );
            updated++;
          }
        },
        { previous, targets }
      );
      // receipts.run resolved, so its first step saved the primary page.
      return {
        post: /** @type {StoredPage} */ (saved),
        retitledLinks: updated,
      };
    } catch (error) {
      // The primary save has its own acknowledgement. Secondary failures must
      // not turn an already-confirmed primary write into a blind retry.
      if (!saved) throw error;
      return { post: saved, retitledLinks: updated, linkRenamePending: true };
    }
  }
  return {
    save,
    list: (/** @type {unknown} */ workspaceId) =>
      receipts.pending(undefined, workspaceId),
    review: (
      /** @type {unknown} */ pageId,
      /** @type {unknown} */ operationId
    ) => receipts.review(pageId, operationId),
  };
}
