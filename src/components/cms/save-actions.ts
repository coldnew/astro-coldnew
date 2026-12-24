import type { Dispatch, RefObject, SetStateAction } from 'react';
import { createNotePatch, type NotePatch } from '../../lib/note-patch';
import { uniqueId } from './browser-utils';
import { withDocumentTimestamps } from './document-timestamps';
import { changedFrontmatter } from './frontmatter-changes';
import type { FormState, PostDetail } from './frontmatter-form';
import { buildFrontmatter, getFormState } from './frontmatter-form';
import type { NoteConflictSnapshot } from './note-conflicts';
import { isNoteConflictSnapshot } from './note-conflicts';
import { draftKey } from './note-drafts';
import { hasUnconfirmedRecoveryCopy } from './note-recovery';
import type { NotesEntry, NotesMode } from './notes-history';
import {
  isPendingNoteSave,
  matchesPendingSave,
  NoteSaveError,
  type PendingNoteSave,
  retainDraftBeforeSave,
  sendPendingNoteSave,
} from './pending-note-save';
import type { PostSummary } from './post-values';
import { slugify } from './post-values';
import type { useDraftRecovery } from './use-draft-recovery';

export type WorkspaceChange = {
  type: 'page' | 'chat' | 'workspaces';
  path?: string;
  id?: string;
  /** File hash after the change; null when the file is gone. */
  revision?: string | null;
  delta?: { version: 1; patch: NotePatch; post: Omit<PostDetail, 'markdown'> };
};

type SaveActionDeps = {
  recovery: ReturnType<typeof useDraftRecovery>;
  canSave: boolean;
  visualInvalid: RefObject<boolean>;
  savingRef: RefObject<boolean>;
  selectionLoadingRef: RefObject<number>;
  conflict: boolean;
  activeRef: RefObject<boolean>;
  selectedPost: PostSummary | undefined;
  currentRef: RefObject<{
    markdown: string;
    form: FormState;
    selectedPath: string;
  }>;
  saveAttemptRef: RefObject<number>;
  selectionRequestRef: RefObject<number>;
  setSaving: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  setSaveError: Dispatch<SetStateAction<string>>;
  setRefreshError: Dispatch<SetStateAction<string>>;
  setStatus: Dispatch<SetStateAction<string>>;
  workspaceDirectories: boolean;
  revisionRef: RefObject<string | undefined>;
  savedFormRef: RefObject<FormState | null>;
  baseSnapshotRef: RefObject<unknown>;
  writeDraft: (
    latestMarkdown?: string,
    identity?: { page: string; path: string; revision: string }
  ) => Promise<void> | undefined;
  snapshotOf: (post: PostDetail) => NoteConflictSnapshot;
  setRetryableSave: Dispatch<SetStateAction<boolean>>;
  setSelectedPath: Dispatch<SetStateAction<string>>;
  /** Reads the editor at call time (its ref is declared after saving). */
  latestMarkdown: () => string;
  mode: NotesMode;
  setMarkdown: Dispatch<SetStateAction<string>>;
  writeEntry: (
    next: NotesEntry,
    how?: 'none' | 'push' | 'replace',
    view?: { mode?: NotesMode; scrollY?: number }
  ) => void;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setPreviewUrl: Dispatch<SetStateAction<string>>;
  setDeferredPageChanges: Dispatch<SetStateAction<WorkspaceChange[]>>;
  setConflict: Dispatch<SetStateAction<boolean>>;
  refreshPostSummary: (post: PostDetail) => Promise<void>;
  loadPosts: () => Promise<void>;
};

/**
 * Saving the open note: sends only changed frontmatter, keeps the local
 * draft until the server confirms, and records conflicts and uncertain
 * requests for recovery. Called on every render with that render's state.
 */
export function createSaveActions({
  recovery,
  canSave,
  visualInvalid,
  savingRef,
  selectionLoadingRef,
  conflict,
  activeRef,
  selectedPost,
  currentRef,
  saveAttemptRef,
  selectionRequestRef,
  setSaving,
  setError,
  setSaveError,
  setRefreshError,
  setStatus,
  workspaceDirectories,
  revisionRef,
  savedFormRef,
  baseSnapshotRef,
  writeDraft,
  snapshotOf,
  setRetryableSave,
  setSelectedPath,
  latestMarkdown,
  mode,
  setMarkdown,
  writeEntry,
  setDirty,
  setPreviewUrl,
  setDeferredPageChanges,
  setConflict,
  refreshPostSummary,
  loadPosts,
}: SaveActionDeps) {
  const {
    pendingNoteSaveRef,
    recoveryModeRef,
    mergeDraftRef,
    draftPageRef,
    draftSessionId,
    setLocalDraft,
    drafts,
    restoredDraftsRef,
  } = recovery;
  const savePost = async () => {
    const existing = pendingNoteSaveRef.current;
    if (
      recoveryModeRef.current !== undefined ||
      (!existing && (!canSave || visualInvalid.current)) ||
      mergeDraftRef.current !== undefined ||
      savingRef.current ||
      selectionLoadingRef.current !== 0 ||
      conflict ||
      !activeRef.current ||
      selectedPost?.deletedAt
    )
      return;
    const snapshot = currentRef.current;
    const pageId =
      draftPageRef.current || selectedPost?.id || `new:${uniqueId()}`;
    draftPageRef.current = pageId;
    const attempt = ++saveAttemptRef.current;
    const selection = selectionRequestRef.current;
    let confirmed = false;
    let confirmedPost: PostDetail | undefined;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setSaveError('');
    setRefreshError('');
    setStatus('儲存中…');
    try {
      if (
        existing !== undefined &&
        (!isPendingNoteSave(existing) || existing.page !== pageId)
      )
        throw new Error(
          '待確認儲存紀錄格式不相容，未送出內容。草稿仍保留，可先複製目前內容備份。'
        );
      const pending: PendingNoteSave = existing ?? {
        version: 2,
        requestId: uniqueId(),
        page: pageId,
        documentId: snapshot.selectedPath ? pageId : undefined,
        form: structuredClone(snapshot.form) as unknown as Record<
          string,
          unknown
        >,
        input: {
          path:
            snapshot.selectedPath ||
            (workspaceDirectories
              ? undefined
              : slugify(snapshot.form.slug || snapshot.form.title)
                ? `${slugify(snapshot.form.slug || snapshot.form.title)}.mdx`
                : undefined),
          revision: revisionRef.current,
          frontmatter: structuredClone(
            withDocumentTimestamps(
              changedFrontmatter(
                buildFrontmatter(snapshot.form),
                savedFormRef.current && snapshot.selectedPath
                  ? buildFrontmatter(savedFormRef.current)
                  : null
              ),
              selectedPost,
              new Date().toISOString(),
              {
                bodyChanged: !(
                  snapshot.selectedPath &&
                  isNoteConflictSnapshot(baseSnapshotRef.current) &&
                  baseSnapshotRef.current.revision === revisionRef.current &&
                  baseSnapshotRef.current.markdown === snapshot.markdown
                ),
              }
            )
          ),
          markdown: snapshot.markdown,
        },
      };
      if (
        !existing &&
        isNoteConflictSnapshot(baseSnapshotRef.current) &&
        baseSnapshotRef.current.revision === pending.input.revision &&
        pending.documentId
      ) {
        pending.input.patch = createNotePatch(
          pending.documentId,
          pending.input.revision,
          baseSnapshotRef.current.markdown,
          pending.input.markdown
        );
      }
      pendingNoteSaveRef.current = pending;
      // Persist the UUID and original request before the server can commit it.
      await retainDraftBeforeSave(writeDraft());
      const payload = await sendPendingNoteSave<PostDetail>(pending);
      const oldKey = draftKey(pageId, draftSessionId);
      revisionRef.current = payload.post.revision;
      savedFormRef.current = {
        ...getFormState(payload.post),
        ...pending.form,
      } as FormState;
      baseSnapshotRef.current = snapshotOf(payload.post);
      pendingNoteSaveRef.current = undefined;
      setRetryableSave(false);
      draftPageRef.current = payload.post.id;
      setSelectedPath(payload.post.path);
      // Account for editor text not yet reported through Yoopta onChange.
      const latest = latestMarkdown();
      if (latest !== currentRef.current.markdown) setMarkdown(latest);
      currentRef.current = {
        ...currentRef.current,
        markdown: latest,
        selectedPath: payload.post.path,
      };
      writeEntry(
        { workspaceId: payload.post.workspaceId, path: payload.post.path },
        'replace',
        { mode }
      );
      const exact = matchesPendingSave(
        latest,
        currentRef.current.form,
        pending
      );
      if (exact) {
        setDirty(false);
        sessionStorage.removeItem('cms-recovery');
        setLocalDraft('idle');
      } else {
        setDirty(true);
        await writeDraft(latest, {
          page: payload.post.id,
          path: payload.post.path,
          revision: payload.post.revision,
        });
        // Move an unsaved new note's newer draft only after its new copy is durable.
        if (
          oldKey !== draftKey(payload.post.id, draftSessionId) &&
          drafts.isPersistent?.() !== false
        ) {
          const oldDraft = (await drafts.list()).find(
            (draft) => draft.key === oldKey
          );
          if (
            oldDraft &&
            isPendingNoteSave(oldDraft.pendingSave) &&
            oldDraft.pendingSave.requestId === pending.requestId
          )
            await drafts.deleteIf(oldDraft);
        }
      }
      // Retire only unchanged snapshots covered by this exact acknowledgement.
      for (const draft of await drafts.list()) {
        const receipt = draft.pendingSave;
        if (
          draft.session === draftSessionId &&
          !draft.retained &&
          draft.mergeDraft === undefined &&
          !hasUnconfirmedRecoveryCopy(draft.recoveryCopy) &&
          (draft.page === pending.page ||
            (isPendingNoteSave(receipt) &&
              receipt.requestId === pending.requestId)) &&
          (receipt === undefined ||
            (isPendingNoteSave(receipt) &&
              receipt.requestId === pending.requestId)) &&
          matchesPendingSave(draft.markdown, draft.form, pending)
        )
          await drafts.deleteIf(draft);
      }
      if (exact || drafts.isPersistent?.() !== false) {
        const records = await drafts.list();
        for (const ancestor of restoredDraftsRef.current) {
          const source = records.find(
            (draft) =>
              draft.key === ancestor.key && draft.version === ancestor.version
          );
          if (source && !source.retained && source.mergeDraft === undefined)
            await drafts.deleteIf(source);
        }
        restoredDraftsRef.current = [];
      }
      setPreviewUrl(
        `${payload.post.previewUrl}${payload.post.previewUrl.includes('?') ? '&' : '?'}revision=${payload.post.revision}`
      );
      confirmed = true;
      confirmedPost = payload.post;
      setStatus('筆記已儲存');
    } catch (error) {
      setRetryableSave(error instanceof NoteSaveError && error.retryable);
      if (
        error instanceof NoteSaveError &&
        error.status === 409 &&
        error.code === 'NOTE_SAVE_REVISION_CONFLICT'
      ) {
        // A definite revision rejection committed nothing. Rebase the latest text,
        // never replace an uncertain network request or replay its stale payload.
        pendingNoteSaveRef.current = undefined;
        setDeferredPageChanges((previous) => [
          ...previous,
          {
            type: 'page',
            path: currentRef.current.selectedPath,
            revision: '',
          },
        ]);
      }
      if (
        error instanceof NoteSaveError &&
        error.status === 409 &&
        error.code !== 'NOTE_SAVE_REVISION_CONFLICT'
      )
        setConflict(true);
      if (error instanceof NoteSaveError && error.status === -1)
        setLocalDraft('failed');
      const message = error instanceof Error ? error.message : String(error);
      const offline =
        error instanceof NoteSaveError && error.code === 'OFFLINE';
      setSaveError(message);
      // Offline is a normal state here, not an error: the draft is on the device.
      if (!offline) setError(message);
      setStatus(offline ? '已暫存在此裝置' : '儲存結果尚未確認，草稿仍保留');
      void writeDraft();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (confirmed) {
      try {
        if (existing && confirmedPost)
          setDeferredPageChanges((previous) => [
            ...previous,
            {
              type: 'page',
              path: confirmedPost.path,
            },
          ]);
        if (confirmedPost) await refreshPostSummary(confirmedPost);
        else await loadPosts();
      } catch {
        if (
          attempt === saveAttemptRef.current &&
          selection === selectionRequestRef.current
        )
          setRefreshError(
            '上一筆儲存已確認，但頁面清單更新失敗。可以只重新整理清單。'
          );
      }
    }
  };
  return { savePost };
}
