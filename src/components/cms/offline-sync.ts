import { uniqueId } from './browser-utils';
import { withDocumentTimestamps } from './document-timestamps';
import { draftSession, draftWriterGone } from './draft-session';
import {
  buildFrontmatter,
  EMPTY_FORM,
  type FormState,
} from './frontmatter-form';
import { browserDraftStore, draftKey, type NoteDraft } from './note-drafts';
import { pendingOfflineAttachments } from './offline-attachments';
import { isOfflineEditDraft } from './offline-edit-draft';
import {
  isPendingNoteSave,
  matchesPendingSave,
  type PendingNoteSave,
  sendPendingNoteSave,
} from './pending-note-save';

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

/**
 * A new note typed in the editor whose window is gone (iOS closed the app while
 * offline). Like Apple Notes it should just be saved, not wait on the home list.
 * Empty ones and drafts held for a merge or recovery are left to the user.
 */
export function isAbandonedNewDraft(
  draft: NoteDraft,
  gone: (session: string) => boolean
) {
  return (
    draft.page.startsWith('new:') &&
    !draft.offlineNew &&
    !draft.retained &&
    draft.mergeDraft === undefined &&
    draft.recoveryCopy === undefined &&
    typeof draft.version === 'string' &&
    typeof draft.markdown === 'string' &&
    typeof draft.form?.title === 'string' &&
    typeof draft.form?.workspaceId === 'string' &&
    (draft.pendingSave === undefined || isPendingNoteSave(draft.pendingSave)) &&
    !pendingOfflineAttachments(draft) &&
    Boolean(draft.markdown.trim() || String(draft.form.title).trim()) &&
    gone(draft.session)
  );
}

/**
 * The editor's own receipt is replayed first (same requestId), so a create the
 * server already did is confirmed instead of made twice; text typed after that
 * receipt follows as a save on the note it created.
 */
async function saveAbandonedNewDraft(draft: NoteDraft) {
  const receipt = isPendingNoteSave(draft.pendingSave)
    ? draft.pendingSave
    : undefined;
  if (!receipt) {
    await sendPendingNoteSave(
      offlineSave({
        ...draft,
        offlineNew: { version: 1 },
        pendingSave: undefined,
      })
    );
    return;
  }
  const { post } = await sendPendingNoteSave<{
    id: string;
    path: string;
    revision: string;
  }>(receipt);
  if (matchesPendingSave(draft.markdown, draft.form, receipt)) return;
  const form = { ...EMPTY_FORM, ...draft.form } as FormState;
  await sendPendingNoteSave({
    version: 2,
    requestId: draft.version as string,
    page: draft.page,
    documentId: post.id,
    form: structuredClone(draft.form),
    input: {
      path: post.path,
      revision: post.revision,
      markdown: draft.markdown,
      // createdAt was set by the create above; only the edit time moves.
      frontmatter: { ...buildFrontmatter(form), updatedAt: draft.updatedAt },
    },
  });
}

/** The draft page this window's editor has open; set by the editor. */
let openDraftPage: () => string = () => '';
export function setOpenDraftPage(read: () => string) {
  openDraftPage = read;
}

/** Sends every clean offline edit and new note; returns how many reached the server. */
export async function syncOfflineEdits() {
  const store = browserDraftStore();
  if (store.isPersistent?.() === false) return 0;
  let synced = 0;
  const gone = await draftWriterGone();
  // Signing in again reloads the same window, which keeps its session: its
  // own new drafts are sent too, unless the editor still has that one open.
  const mine = draftSession();
  for (const draft of await store.list()) {
    const idle = (session: string) =>
      session === mine
        ? draft.page !== openDraftPage()
        : gone?.(session) === true;
    if (isAbandonedNewDraft(draft, idle)) {
      try {
        await saveAbandonedNewDraft(draft);
        if (await store.deleteIf(draft)) synced++;
      } catch {
        // Conflict or network: it stays on the home list for the manual path.
      }
      continue;
    }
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
  if (synced) window.dispatchEvent(new Event(DRAFTS_SYNCED));
  return synced;
}
export const DRAFTS_SYNCED = 'notes:drafts-synced';

/**
 * Everything on this device not yet on the server, for the 待同步 count every
 * app shows: unsent saves, offline edits and new notes or diary days.
 */
export function pendingSyncTitles(drafts: NoteDraft[]) {
  return drafts
    .filter(
      (draft) =>
        draft.pendingSave !== undefined ||
        Boolean(draft.offlineEdit) ||
        Boolean(draft.offlineNew) ||
        (draft.page.startsWith('new:') && Boolean(draft.markdown?.trim()))
    )
    .map(
      (draft) =>
        String(draft.form?.daily ?? '') ||
        String(draft.form?.title ?? '').trim() ||
        '未命名筆記'
    );
}
