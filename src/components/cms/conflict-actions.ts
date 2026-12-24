import type { Dispatch, RefObject, SetStateAction } from 'react';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { uniqueId } from './browser-utils';
import type { Mode } from './editor-catalog';
import type { FormState, PostDetail } from './frontmatter-form';
import { draftSignature, getFormState } from './frontmatter-form';
import type { NoteConflictSnapshot } from './note-conflicts';
import { draftKey } from './note-drafts';
import {
  compileNoteMerge,
  isNoteMergeDraft,
  type NoteMergeDraft,
} from './note-merge';
import {
  isNoteRecoveryCopy,
  type NoteRecoveryCopy,
  privateRecoveryFrontmatter,
  recoveryMetadataMatches,
} from './note-recovery';
import type { NotesEntry, NotesMode, SelectOptions } from './notes-history';
import { isOfflineEditDraft } from './offline-edit-draft';
import {
  NoteSaveError,
  type PendingNoteSave,
  retainDraftBeforeSave,
  sendPendingNoteSave,
} from './pending-note-save';
import { slugify } from './post-values';
import { errorText, fetchJson } from './request-utils';
import type { useDraftRecovery } from './use-draft-recovery';

type ConflictActionDeps = {
  recovery: ReturnType<typeof useDraftRecovery>;
  savingRef: RefObject<boolean>;
  uploadingRef: RefObject<boolean>;
  selectionLoadingRef: RefObject<number>;
  setSaving: Dispatch<SetStateAction<boolean>>;
  currentRef: RefObject<{
    markdown: string;
    form: FormState;
    selectedPath: string;
  }>;
  localConflictSnapshot: () => NoteConflictSnapshot;
  workspaceDirectories: boolean;
  writeDraftRef: RefObject<
    (
      latestMarkdown?: string,
      identity?: { page: string; path: string; revision: string }
    ) => Promise<void> | undefined
  >;
  latestMarkdownRef: RefObject<() => string>;
  setSaveError: Dispatch<SetStateAction<string>>;
  loadPosts: () => Promise<void>;
  selectPost: (
    path: string,
    options?: SelectOptions,
    providedPost?: PostDetail
  ) => Promise<boolean>;
  conflictReviewRequestRef: RefObject<number>;
  selectionRequestRef: RefObject<number>;
  setConflictReview: Dispatch<
    SetStateAction<{
      id: string;
      remote?: PostDetail;
      busy: boolean;
      error: string;
    } | null>
  >;
  conflictReview: {
    id: string;
    remote?: PostDetail;
    busy: boolean;
    error: string;
  } | null;
  revisionRef: RefObject<string | undefined>;
  snapshotOf: (post: PostDetail) => NoteConflictSnapshot;
  setOutlineOpen: Dispatch<SetStateAction<boolean>>;
  baseSnapshotRef: RefObject<unknown>;
  savedFormRef: RefObject<FormState | null>;
  dirtyRef: RefObject<boolean>;
  modeRef: RefObject<Mode>;
  editorDocumentRef: RefObject<number>;
  setForm: Dispatch<SetStateAction<FormState>>;
  setMarkdown: Dispatch<SetStateAction<string>>;
  setSelectedPath: Dispatch<SetStateAction<string>>;
  setMode: Dispatch<SetStateAction<Mode>>;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setConflict: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  setSyntaxError: Dispatch<SetStateAction<string>>;
  visualInvalid: RefObject<boolean>;
  writeEntry: (
    next: NotesEntry,
    how?: 'none' | 'push' | 'replace',
    view?: { mode?: NotesMode; scrollY?: number }
  ) => void;
  saveRef: RefObject<() => Promise<void>>;
  settleEditorInput: () => void;
  setStatus: Dispatch<SetStateAction<string>>;
};

/**
 * Recovery copies, merge proposals and save conflicts: reading the other
 * version, merging, keeping a local copy, or accepting the version on disk.
 * Called on every render with that render's state.
 */
export function createConflictActions({
  recovery,
  savingRef,
  uploadingRef,
  selectionLoadingRef,
  setSaving,
  currentRef,
  localConflictSnapshot,
  workspaceDirectories,
  writeDraftRef,
  latestMarkdownRef,
  setSaveError,
  loadPosts,
  selectPost,
  conflictReviewRequestRef,
  selectionRequestRef,
  setConflictReview,
  conflictReview,
  revisionRef,
  snapshotOf,
  setOutlineOpen,
  baseSnapshotRef,
  savedFormRef,
  dirtyRef,
  modeRef,
  editorDocumentRef,
  setForm,
  setMarkdown,
  setSelectedPath,
  setMode,
  setDirty,
  setConflict,
  setError,
  setSyntaxError,
  visualInvalid,
  writeEntry,
  saveRef,
  settleEditorInput,
  setStatus,
}: ConflictActionDeps) {
  const {
    setRecoveryNotice,
    recoveryCopyRef,
    recoveryModeRef,
    updateRecoveryCopy,
    draftPageRef,
    setLocalDraft,
    setMergeOpen,
    updateMergeDraft,
    setMergeError,
    mergeDraftRef,
    retainDraftOnWriteRef,
    drafts,
    restoredDraftsRef,
    updateRecoveryMode,
    pendingNoteSaveRef,
    setDraftNotice,
    draftSessionId,
  } = recovery;
  const recoverLocalCopy = async () => {
    if (
      savingRef.current ||
      uploadingRef.current ||
      selectionLoadingRef.current
    )
      return;
    savingRef.current = true;
    setSaving(true);
    setRecoveryNotice('正在另存私人復原筆記…');
    try {
      const existing = recoveryCopyRef.current;
      if (existing !== undefined && !isNoteRecoveryCopy(existing))
        throw new Error(
          '復原紀錄格式不相容；原內容仍保留，請先複製備份，不猜測重送。'
        );
      if (isNoteRecoveryCopy(existing) && existing.confirmed) {
        setRecoveryNotice('這份私人復原筆記已確認，原筆記的衝突仍待處理。');
        return;
      }
      const current = currentRef.current;
      const local = localConflictSnapshot();
      const requestId = uniqueId();
      const title = `${current.form.title || '未命名筆記'}（本地復原${workspaceDirectories ? '' : ` ${requestId.slice(0, 8)}`}）`;
      const parent = (recoveryModeRef.current?.path ?? current.selectedPath)
        .split('/')
        .slice(0, -1)
        .join('/');
      const next: NoteRecoveryCopy = existing ?? {
        version: 1,
        pending: {
          version: 2,
          requestId,
          page: `new:${requestId}`,
          form: {
            ...structuredClone(current.form),
            title,
            published: false,
            parentId: '',
          },
          input: {
            ...(workspaceDirectories
              ? {}
              : { path: `${parent ? `${parent}/` : ''}${slugify(title)}.mdx` }),
            frontmatter: privateRecoveryFrontmatter(
              local.frontmatter,
              title,
              current.form.workspaceId
            ),
            preserveEmptyFields: Object.keys(local.frontmatter).filter(
              (key) =>
                local.frontmatter[key] === null || local.frontmatter[key] === ''
            ),
            markdown: local.markdown,
          },
        },
      };
      updateRecoveryCopy(next);
      await retainDraftBeforeSave(writeDraftRef.current(local.markdown));
      const { post } = await sendPendingNoteSave<PostDetail>(next.pending);
      if (
        post.frontmatter.published !== false ||
        post.id === draftPageRef.current ||
        !recoveryMetadataMatches(
          next.pending.input.frontmatter,
          post.frontmatter
        )
      )
        throw new Error(
          '副本的屬性、私人狀態或識別碼不符，未確認另存；原內容仍保留，請檢查檔案。'
        );
      updateRecoveryCopy({
        ...next,
        confirmed: {
          id: post.id,
          path: post.path,
          revision: post.revision,
          title: String(post.frontmatter.title),
        },
      });
      await writeDraftRef.current(latestMarkdownRef.current());
      setRecoveryNotice(
        '已確認另存送出時的內容為私人筆記。原筆記與目前編輯器的後續修改仍保留。'
      );
      setSaveError((message) =>
        message.startsWith('私人另存尚未確認')
          ? '私人復原筆記已確認；原筆記仍待比較與處理。'
          : message
      );
      void loadPosts().catch(() => {});
    } catch (error) {
      if (error instanceof NoteSaveError && error.status === -1)
        setLocalDraft('failed');
      setRecoveryNotice(
        `另存尚未完成確認：${errorText(error)} 原請求與目前內容仍保留，可重試同一筆另存。`
      );
      void writeDraftRef.current(latestMarkdownRef.current());
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const openRecoveredCopy = async () => {
    const record = recoveryCopyRef.current;
    if (!isNoteRecoveryCopy(record) || !record.confirmed) return;
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(record.confirmed.id)}`
      );
      await selectPost(post.path);
    } catch (error) {
      setRecoveryNotice(`無法開啟復原筆記：${errorText(error)}`);
    }
  };

  const readConflictVersion = async () => {
    if (savingRef.current || uploadingRef.current) return;
    setMergeOpen(false);
    const id = draftPageRef.current;
    const request = ++conflictReviewRequestRef.current;
    const selection = selectionRequestRef.current;
    setConflictReview({ id, busy: true, error: '' });
    try {
      if (!id || id.startsWith('new:'))
        throw new Error(
          '這篇新筆記尚未取得檔案識別碼，請先重試確認儲存，或複製內容備份。'
        );
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (post.id !== id) throw new Error('筆記身分不符，未載入比較。');
      if (
        request !== conflictReviewRequestRef.current ||
        selection !== selectionRequestRef.current
      )
        return;
      setConflictReview({ id, remote: post, busy: false, error: '' });
    } catch (error) {
      if (
        request !== conflictReviewRequestRef.current ||
        selection !== selectionRequestRef.current
      )
        return;
      setConflictReview({
        id,
        busy: false,
        error: `無法讀取比較版本：${errorText(error)}`,
      });
    }
  };

  const persistMergeProposal = (value: NoteMergeDraft) => {
    if (savingRef.current) return;
    const next = { ...value, editId: uniqueId() };
    updateMergeDraft(next);
    setMergeError('');
    void writeDraftRef.current(latestMarkdownRef.current());
  };
  const prepareMerge = () => {
    if (savingRef.current || uploadingRef.current) return;
    if (mergeDraftRef.current !== undefined) {
      setMergeOpen(true);
      conflictReviewRequestRef.current++;
      setConflictReview(null);
      return;
    }
    const remote = conflictReview?.remote;
    if (
      !remote ||
      remote.id !== draftPageRef.current ||
      remote.frontmatter.deletedAt ||
      !revisionRef.current
    )
      return;
    const local = localConflictSnapshot();
    persistMergeProposal({
      version: 1,
      editId: uniqueId(),
      pageId: remote.id,
      sourceRevision: revisionRef.current,
      sourceMarkdown: local.markdown,
      sourceForm: structuredClone(currentRef.current.form) as unknown as Record<
        string,
        unknown
      >,
      reviewed: snapshotOf(remote),
      markdown: local.markdown,
      metadataText: JSON.stringify(remote.frontmatter, null, 2),
    });
    setMergeOpen(true);
    conflictReviewRequestRef.current++;
    setConflictReview(null);
    setOutlineOpen(false);
  };
  const refreshMerge = async () => {
    const proposal = mergeDraftRef.current;
    if (
      !isNoteMergeDraft(proposal) ||
      savingRef.current ||
      uploadingRef.current
    )
      return;
    if (
      !window.confirm(
        '更新比較基準並保留提案？請重新核對磁碟原文與屬性，再決定是否合併。'
      )
    )
      return;
    const selection = selectionRequestRef.current;
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(proposal.pageId)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (
        selection !== selectionRequestRef.current ||
        mergeDraftRef.current !== proposal
      )
        return;
      if (
        post.id !== proposal.pageId ||
        post.workspaceId !== currentRef.current.form.workspaceId ||
        post.frontmatter.deletedAt
      )
        throw new Error('筆記已移動或回收，請重新開啟比較或另存本地內容。');
      persistMergeProposal({
        ...proposal,
        reviewed: snapshotOf(post),
        sourceMarkdown: latestMarkdownRef.current(),
        sourceForm: structuredClone(
          currentRef.current.form
        ) as unknown as Record<string, unknown>,
        sourceRevision: revisionRef.current ?? proposal.sourceRevision,
      });
    } catch (error) {
      if (selection === selectionRequestRef.current)
        setMergeError(errorText(error));
    }
  };
  const discardMerge = () => {
    if (
      savingRef.current ||
      !window.confirm('放棄這份合併提案？原筆記與保留的本地內容不會刪除。')
    )
      return;
    updateMergeDraft(undefined);
    setMergeError('');
    void writeDraftRef.current(latestMarkdownRef.current());
  };

  const applyMerge = async () => {
    const proposal = mergeDraftRef.current;
    if (
      savingRef.current ||
      uploadingRef.current ||
      !isNoteMergeDraft(proposal) ||
      proposal.pageId !== draftPageRef.current
    )
      return;
    const signature = draftSignature(
      proposal.sourceMarkdown,
      proposal.sourceForm
    );
    const sourceMatches = () =>
      revisionRef.current === proposal.sourceRevision &&
      draftSignature(latestMarkdownRef.current(), currentRef.current.form) ===
        signature;
    try {
      compileNoteMerge(
        proposal.reviewed,
        proposal.markdown,
        proposal.metadataText,
        proposal.reviewed.revision
      );
      if (!sourceMatches())
        throw new Error('原編輯器內容已變更；請更新比較基準，提案仍保留。');
    } catch (error) {
      setMergeError(errorText(error));
      return;
    }
    if (
      !window.confirm(
        '確認儲存合併內容？原本地內容與舊請求會獨立保留為草稿，這不會發布文章。'
      )
    )
      return;
    const selection = selectionRequestRef.current;
    savingRef.current = true;
    setSaving(true);
    let staged = false;
    let ready = false;
    try {
      retainDraftOnWriteRef.current = true;
      await retainDraftBeforeSave(
        writeDraftRef.current(latestMarkdownRef.current())
      );
      if (drafts.isPersistent?.() !== true)
        throw new Error('無法持久保留原內容，請先另存私人副本或複製備份。');
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(proposal.pageId)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (
        selection !== selectionRequestRef.current ||
        mergeDraftRef.current !== proposal ||
        !sourceMatches()
      )
        throw new Error('原內容或提案已變更，未套用合併；請重新檢查。');
      if (
        post.id !== proposal.pageId ||
        post.workspaceId !== String(proposal.sourceForm.workspaceId) ||
        post.frontmatter.deletedAt
      )
        throw new Error('筆記已移動或回收，請重新開啟比較或另存本地內容。');
      const compiled = compileNoteMerge(
        proposal.reviewed,
        proposal.markdown,
        proposal.metadataText,
        post.revision
      );
      parseKnowledge(
        compiled.markdown,
        post.path.endsWith('.md') ? 'md' : 'mdx'
      );
      await archiveLocalVersion(signature, selection);
      const offlineSources = await drafts.list();
      const offlineLineage = restoredDraftsRef.current.filter((ancestor) =>
        offlineSources.some(
          (draft) =>
            draft.key === ancestor.key &&
            draft.version === ancestor.version &&
            isOfflineEditDraft(draft)
        )
      );
      if (!sourceMatches() || mergeDraftRef.current !== proposal)
        throw new Error('原內容或提案已變更，未套用合併；請重新檢查。');
      const target = JSON.parse(proposal.metadataText) as Record<
        string,
        unknown
      >;
      const mergedForm = getFormState({ ...post, frontmatter: target });
      const pending: PendingNoteSave = {
        version: 2,
        requestId: uniqueId(),
        page: post.id,
        documentId: post.id,
        form: structuredClone(mergedForm) as unknown as Record<string, unknown>,
        input: {
          path: post.path,
          revision: compiled.revision,
          markdown: compiled.markdown,
          frontmatter: compiled.frontmatter,
          preserveEmptyFields: compiled.preserveEmptyFields,
        },
      };
      retainDraftOnWriteRef.current = false;
      updateMergeDraft(undefined);
      updateRecoveryMode(undefined);
      updateRecoveryCopy(undefined);
      // The original body has an independent retained archive. Retire only
      // these exact offline ancestors after the merged request is acknowledged.
      restoredDraftsRef.current = offlineLineage;
      baseSnapshotRef.current = snapshotOf(post);
      savedFormRef.current = getFormState(post);
      revisionRef.current = post.revision;
      pendingNoteSaveRef.current = pending;
      currentRef.current = {
        markdown: compiled.markdown,
        form: mergedForm,
        selectedPath: post.path,
      };
      draftPageRef.current = post.id;
      dirtyRef.current = true;
      modeRef.current = 'markdown';
      editorDocumentRef.current++;
      setForm(mergedForm);
      setMarkdown(compiled.markdown);
      setSelectedPath(post.path);
      setMode('markdown');
      setDirty(true);
      setDraftNotice('已套用合併提案');
      setConflict(false);
      setSaveError('');
      setError('');
      setSyntaxError('');
      visualInvalid.current = false;
      conflictReviewRequestRef.current++;
      setConflictReview(null);
      writeEntry(
        { workspaceId: post.workspaceId, path: post.path },
        'replace',
        { mode: 'markdown' }
      );
      staged = true;
      await retainDraftBeforeSave(writeDraftRef.current(compiled.markdown));
      ready = true;
    } catch (error) {
      const message = `合併尚未送出：${errorText(error)}`;
      setMergeError(message);
      if (staged) setSaveError(message);
      retainDraftOnWriteRef.current = false;
      void writeDraftRef.current(latestMarkdownRef.current());
    } finally {
      retainDraftOnWriteRef.current = false;
      savingRef.current = false;
      setSaving(false);
    }
    if (ready) requestAnimationFrame(() => void saveRef.current());
  };

  const archiveLocalVersion = async (signature: string, selection: number) => {
    const matches = (await drafts.list()).filter(
      (draft) => draft.key === draftKey(draftPageRef.current, draftSessionId)
    );
    const source = matches[0];
    if (
      !source ||
      matches.length !== 1 ||
      draftSignature(source.markdown, source.form) !== signature
    )
      throw new Error('草稿已變更，請重新檢查後再繼續。');
    const stillCurrent = () =>
      selection === selectionRequestRef.current &&
      !uploadingRef.current &&
      draftSignature(latestMarkdownRef.current(), currentRef.current.form) ===
        signature;
    if (!stillCurrent())
      throw new Error('讀取期間又有修改，已保留最新內容；請再確認一次。');
    const archiveSession = `retained:${uniqueId()}`;
    const retained = {
      ...source,
      key: draftKey(source.page, archiveSession),
      session: archiveSession,
      retained: true,
      version: uniqueId(),
      updatedAt: new Date().toISOString(),
    };
    if (!(await drafts.archiveIf(source, retained)))
      throw new Error('草稿保留未完成，未切換版本；請重試。');
    if (!stillCurrent())
      throw new Error('保留期間又有修改，已保留最新內容；請再確認一次。');
  };

  const acceptDiskVersion = async () => {
    if (
      savingRef.current ||
      uploadingRef.current ||
      selectionLoadingRef.current
    )
      return;
    if (
      !window.confirm(
        '採用磁碟版本？目前內容與待確認請求會保留為需手動還原的本機草稿，不會自動套回。'
      )
    )
      return;
    const selection = selectionRequestRef.current;
    const id = draftPageRef.current;
    settleEditorInput();
    const latest = latestMarkdownRef.current();
    const signature = draftSignature(latest, currentRef.current.form);
    savingRef.current = true;
    setSaving(true);
    try {
      if (!id || id.startsWith('new:'))
        throw new Error('新筆記尚未確認身分，請先確認儲存或另存私人副本。');
      retainDraftOnWriteRef.current = true;
      await retainDraftBeforeSave(writeDraftRef.current(latest));
      if (drafts.isPersistent?.() !== true)
        throw new Error(
          '無法將原內容持久保存至本機，請先另存私人副本或複製備份。'
        );
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (post.id !== id) throw new Error('筆記身分不符，原內容仍保留。');
      if (post.frontmatter.deletedAt)
        throw new Error('筆記已在垃圾桶，請先還原，或另存目前的本地內容。');
      await archiveLocalVersion(signature, selection);
      // Use the version we just read; a second GET could silently choose a different one.
      savingRef.current = false;
      dirtyRef.current = false;
      setDirty(false);
      pendingNoteSaveRef.current = undefined;
      const loaded = await selectPost(
        post.path,
        { confirmed: true, history: 'replace', mode: modeRef.current },
        post
      );
      if (!loaded)
        throw new Error('磁碟版本尚未載入，本機保留草稿仍可手動還原。');
      conflictReviewRequestRef.current++;
      setConflictReview(null);
      setStatus('已採用磁碟版本；本地內容保留為需手動還原的草稿');
    } catch (error) {
      retainDraftOnWriteRef.current = false;
      setError(`無法採用磁碟版本：${errorText(error)}`);
      void writeDraftRef.current(latestMarkdownRef.current());
    } finally {
      retainDraftOnWriteRef.current = false;
      savingRef.current = false;
      setSaving(false);
    }
  };
  return {
    recoverLocalCopy,
    openRecoveredCopy,
    readConflictVersion,
    persistMergeProposal,
    prepareMerge,
    refreshMerge,
    discardMerge,
    applyMerge,
    acceptDiskVersion,
  };
}
