import { autoMergeNote } from './note-auto-merge';
import {
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
} from './note-conflicts';
import { type DraftStore, draftKey, type NoteDraft } from './note-drafts';

/** Only a proven writer may silently rebase. A predecessor ID is read-only. */
export function planDraftResume(
  draft: NoteDraft,
  session: string,
  remote: { id: string; workspaceId: string; snapshot: NoteConflictSnapshot },
  local: NoteConflictSnapshot
) {
  if (
    draft.session !== session ||
    draft.key !== draftKey(draft.page, session) ||
    draft.page !== remote.id ||
    draft.workspaceId !== remote.workspaceId ||
    draft.retained ||
    draft.offlineEdit !== undefined ||
    draft.pendingSave !== undefined ||
    draft.mergeDraft !== undefined ||
    draft.recoveryCopy !== undefined ||
    !isNoteConflictSnapshot(draft.base) ||
    draft.base.revision !== draft.baseRevision ||
    local.revision !== draft.baseRevision ||
    draft.base.frontmatter.id !== remote.id ||
    draft.base.frontmatter.locked ||
    local.frontmatter.locked ||
    remote.snapshot.frontmatter.locked ||
    local.frontmatter.deletedAt ||
    remote.snapshot.frontmatter.deletedAt ||
    draft.form.workspaceId !== remote.workspaceId
  )
    return undefined;
  return autoMergeNote(draft.base, local, remote.snapshot);
}

/** Keep an independent backup until the persisted merge is adopted by the UI.
 * Cancellation/failure leaves that backup recoverable; no request is sent here. */
export async function persistDraftResume(
  store: DraftStore,
  source: NoteDraft,
  next: NoteDraft,
  backup: NoteDraft
) {
  if (store.isPersistent?.() !== true) return false;
  if (!(await store.archiveIf(source, backup, true))) return false;
  return (
    store.isPersistent?.() === true && (await store.replaceIf(source, next))
  );
}
