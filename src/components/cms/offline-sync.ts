import { uniqueId } from './browser-utils';
import { withDocumentTimestamps } from './document-timestamps';
import {
  buildFrontmatter,
  EMPTY_FORM,
  type FormState,
} from './frontmatter-form';
import { browserDraftStore, draftKey, type NoteDraft } from './note-drafts';
import { pendingOfflineAttachments } from './offline-attachments';
import { isOfflineEditDraft } from './offline-edit-draft';
import { type PendingNoteSave, sendPendingNoteSave } from './pending-note-save';

export function isOfflineNewDraft(draft: NoteDraft) {
  const flag = draft.offlineNew as { version?: unknown } | null | undefined;
  return (
    flag?.version === 1 &&
    draft.page.startsWith('new:') &&
    typeof draft.markdown === 'string' &&
    typeof draft.form?.title === 'string' &&
    typeof draft.form?.workspaceId === 'string' &&
    draft.pendingSave === undefined
  );
}

/** A note written on the offline screen, created on the server at the next sync. */
export function createOfflineNewDraft(workspaceId: string): NoteDraft {
  const page = `new:${uniqueId()}`;
  const session = 'offline-new';
  return {
    key: draftKey(page, session),
    page,
    session,
    workspaceId,
    path: '',
    markdown: '',
    form: { ...EMPTY_FORM, workspaceId },
    offlineNew: { version: 1 },
    updatedAt: new Date().toISOString(),
    version: uniqueId(),
  };
}

/** What to do with a stored draft once the server is reachable again. */
export function offlineSyncAction(draft: NoteDraft): 'save' | 'drop' | 'skip' {
  if (isOfflineNewDraft(draft))
    return draft.markdown.trim() || String(draft.form.title).trim()
      ? 'save'
      : 'drop';
  if (!isOfflineEditDraft(draft) || pendingOfflineAttachments(draft))
    return 'skip';
  return draft.markdown === (draft.base as { markdown?: string }).markdown
    ? 'drop'
    : 'save';
}

/**
 * Keyed by the draft's own version, so a retry after a lost response replays the
 * same request instead of writing twice. An edit is a body-only save against its
 * base revision: the server rejects it (409) if the note changed meanwhile, and
 * such drafts stay for the manual compare in the workspace.
 */
export function offlineSave(draft: NoteDraft): PendingNoteSave {
  const base = {
    version: 2 as const,
    requestId: draft.version as string,
    page: draft.page,
    form: structuredClone(draft.form),
  };
  if (isOfflineNewDraft(draft)) {
    const form = { ...EMPTY_FORM, ...draft.form } as FormState;
    return {
      ...base,
      input: {
        markdown: draft.markdown,
        frontmatter: withDocumentTimestamps(
          buildFrontmatter(form),
          undefined,
          draft.updatedAt
        ),
      },
    };
  }
  return {
    ...base,
    documentId: draft.page,
    input: {
      path: draft.path,
      revision: draft.baseRevision,
      markdown: draft.markdown,
      frontmatter: {},
    },
  };
}

/** Sends every clean offline edit and new note; returns how many reached the server. */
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
      // shortcut: for a new note that edit would be created again as a second note on the next
      // sync; rare (needs two offline windows), upgrade by recording the created id on the draft.
      if ((await store.deleteIf(draft)) && action === 'save') synced++;
    } catch {
      // Conflict, lock or network: the draft stays for the manual path.
    }
  }
  return synced;
}
