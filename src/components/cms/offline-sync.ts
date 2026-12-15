import { browserDraftStore, type NoteDraft } from './note-drafts';
import { pendingOfflineAttachments } from './offline-attachments';
import { isOfflineEditDraft } from './offline-edit-draft';
import { type PendingNoteSave, sendPendingNoteSave } from './pending-note-save';

/** What to do with a stored draft once the server is reachable again. */
export function offlineSyncAction(draft: NoteDraft): 'save' | 'drop' | 'skip' {
  if (!isOfflineEditDraft(draft) || pendingOfflineAttachments(draft))
    return 'skip';
  return draft.markdown === (draft.base as { markdown?: string }).markdown
    ? 'drop'
    : 'save';
}

/**
 * Body-only save of an offline edit, keyed by the draft's own version so a
 * retry after a lost response replays the same request instead of writing twice.
 * The server rejects it (409) if the note changed since the offline copy; such
 * drafts stay for the manual compare in the workspace.
 */
export function offlineSave(draft: NoteDraft): PendingNoteSave {
  return {
    version: 2,
    requestId: draft.version as string,
    page: draft.page,
    documentId: draft.page,
    form: structuredClone(draft.form) as unknown as Record<string, unknown>,
    input: {
      path: draft.path,
      revision: draft.baseRevision,
      markdown: draft.markdown as string,
      frontmatter: {},
    },
  };
}

/** Sends every clean offline edit; returns how many reached the server. */
export async function syncOfflineEdits() {
  const store = browserDraftStore();
  if (store.isPersistent?.() === false) return 0;
  let synced = 0;
  for (const draft of await store.list()) {
    const action = offlineSyncAction(draft);
    if (action === 'skip' || typeof draft.version !== 'string') continue;
    try {
      if (action === 'save') await sendPendingNoteSave(offlineSave(draft));
      // deleteIf: an edit made meanwhile in another window keeps its draft.
      if ((await store.deleteIf(draft)) && action === 'save') synced++;
    } catch {
      // Conflict, lock or network: the draft stays for the manual path.
    }
  }
  return synced;
}
