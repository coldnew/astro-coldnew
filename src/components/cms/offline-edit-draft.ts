import { uniqueId } from './browser-utils';
import { isNoteConflictSnapshot } from './note-conflicts';
import { draftKey, type NoteDraft } from './note-drafts';
import { validAttachmentManifest } from './offline-attachments';
import type { OfflinePage } from './offline-store';

/** Prefix is injective over the leased normal session; it never shares its mutable slot. */
export const offlineEditSession = (session: string) =>
  `offline-edit:${session}`;
export function isOfflineEditDraft(draft: NoteDraft) {
  const flag = draft.offlineEdit as { version?: unknown } | null;
  return Boolean(
    flag &&
      flag.version === 1 &&
      validAttachmentManifest(draft.offlineAttachments) &&
      isNoteConflictSnapshot(draft.base) &&
      draft.base.revision === draft.baseRevision &&
      draft.base.frontmatter.id === draft.page &&
      !draft.base.frontmatter.locked &&
      !draft.base.frontmatter.deletedAt &&
      typeof draft.markdown === 'string' &&
      Boolean(draft.form) &&
      typeof draft.form === 'object' &&
      typeof draft.form.title === 'string' &&
      draft.form.workspaceId === draft.workspaceId &&
      draft.key === draftKey(draft.page, draft.session) &&
      !draft.retained &&
      draft.pendingSave === undefined &&
      draft.mergeDraft === undefined &&
      draft.recoveryCopy === undefined
  );
}
export function offlineEditAllowed(page: OfflinePage) {
  return (
    page.format === 1 &&
    typeof page.id === 'string' &&
    /^[a-f0-9]{64}$/.test(page.revision) &&
    /\.mdx?$/.test(page.path) &&
    isNoteConflictSnapshot({
      revision: page.revision,
      markdown: page.markdown,
      frontmatter: page.frontmatter,
    }) &&
    page.frontmatter.id === page.id &&
    !page.frontmatter.locked &&
    !page.frontmatter.deletedAt
  );
}
export function createOfflineEditDraft(
  page: OfflinePage,
  session: string,
  source?: NoteDraft
): NoteDraft {
  if (!offlineEditAllowed(page))
    throw new Error('此離線副本缺少完整基準或已鎖定，請連線更新後再編輯。');
  if (
    source &&
    (!isOfflineEditDraft(source) ||
      source.page !== page.id ||
      source.workspaceId !== page.workspaceId)
  )
    throw new Error('無法安全載入這份離線草稿，原紀錄仍保留。');
  const owner = offlineEditSession(session);
  return {
    key: draftKey(page.id, owner),
    page: page.id,
    session: owner,
    workspaceId: page.workspaceId,
    path: source?.path ?? page.path,
    baseRevision: source?.baseRevision ?? page.revision,
    base: structuredClone(
      source?.base ?? {
        revision: page.revision,
        markdown: page.markdown,
        frontmatter: page.frontmatter,
      }
    ),
    markdown: source?.markdown ?? page.markdown,
    form: structuredClone(
      source?.form ?? {
        workspaceId: page.workspaceId,
        title:
          typeof page.frontmatter.title === 'string'
            ? page.frontmatter.title
            : '',
      }
    ),
    offlineEdit: { version: 1 },
    ...(source?.offlineAttachments
      ? { offlineAttachments: structuredClone(source.offlineAttachments) }
      : {}),
    updatedAt: new Date().toISOString(),
    version: uniqueId(),
    ...(source && source.key !== draftKey(page.id, owner) && source.version
      ? {
          restoredFrom: [
            ...(source.restoredFrom ?? []),
            { key: source.key, version: source.version },
          ],
        }
      : source?.restoredFrom
        ? { restoredFrom: source.restoredFrom }
        : {}),
  };
}
