import type { Dispatch, RefObject, SetStateAction } from 'react';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { uniqueId } from './browser-utils';
import { sameDraftSnapshot } from './draft-inventory';
import { compareDraft, type DraftComparison } from './draft-offer';
import type { Mode } from './editor-catalog';
import { changedFrontmatter } from './frontmatter-changes';
import type { FormState, PostDetail } from './frontmatter-form';
import {
  buildFrontmatter,
  draftSignature,
  EMPTY_FORM,
  getFormState,
} from './frontmatter-form';
import type { NoteConflictSnapshot } from './note-conflicts';
import {
  isNoteConflictSnapshot,
  projectConflictFrontmatter,
} from './note-conflicts';
import { persistDraftResume, planDraftResume } from './note-draft-resume';
import {
  decideDraft,
  draftKey,
  draftWriterGone,
  type NoteDraft,
  obsoleteDrafts,
} from './note-drafts';
import {
  hasUnconfirmedRecoveryCopy,
  isNoteRecoveryCopy,
} from './note-recovery';
import type { NotesEntry } from './notes-history';
import { isServingOffline } from './offline-api';
import { pendingOfflineAttachments } from './offline-attachments';
import { isOfflineEditDraft } from './offline-edit-draft';
import { isPendingNoteSave, retainDraftBeforeSave } from './pending-note-save';
import { fetchJson } from './request-utils';
import type { useDraftRecovery } from './use-draft-recovery';

type DraftActionDeps = {
  recovery: ReturnType<typeof useDraftRecovery>;
  inputVersionRef: RefObject<number>;
  selectionRequestRef: RefObject<number>;
  dirtyRef: RefObject<boolean>;
  savingRef: RefObject<boolean>;
  snapshotOf: (post: PostDetail) => NoteConflictSnapshot;
  setSelectedPath: Dispatch<SetStateAction<string>>;
  currentRef: RefObject<{
    markdown: string;
    form: FormState;
    selectedPath: string;
  }>;
  setPreviewUrl: Dispatch<SetStateAction<string>>;
  writeEntry: (next: NotesEntry, how?: 'none' | 'push' | 'replace') => void;
  setError: Dispatch<SetStateAction<string>>;
  setSaveError: Dispatch<SetStateAction<string>>;
  baseSnapshotRef: RefObject<unknown>;
  savedFormRef: RefObject<FormState | null>;
  setRetryableSave: Dispatch<SetStateAction<boolean>>;
  revisionRef: RefObject<string | undefined>;
  setForm: Dispatch<SetStateAction<FormState>>;
  setMarkdown: Dispatch<SetStateAction<string>>;
  loadIntoEditor: (
    body: string,
    sourcePath?: string,
    focusEmpty?: boolean,
    preserveHistory?: boolean
  ) => boolean;
  visualInvalid: RefObject<boolean>;
  setSyntaxError: Dispatch<SetStateAction<string>>;
  setMode: Dispatch<SetStateAction<Mode>>;
  modeRef: RefObject<Mode>;
  activeRef: RefObject<boolean>;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setStatus: Dispatch<SetStateAction<string>>;
  dirty: boolean;
  editorDocumentRef: RefObject<number>;
  setRecentUploads: (value: []) => void;
  setConflict: Dispatch<SetStateAction<boolean>>;
  setRefreshError: Dispatch<SetStateAction<string>>;
  uploadingRef: RefObject<boolean>;
  selectionLoadingRef: RefObject<number>;
  workspaces: { id: string }[];
  displayedEntryRef: RefObject<NotesEntry | null>;
  latestMarkdownRef: RefObject<() => string>;
  writeDraftRef: RefObject<
    (
      latestMarkdown?: string,
      identity?: { page: string; path: string; revision: string }
    ) => Promise<void> | undefined
  >;
  selectPost: (
    path: string,
    options: {
      confirmed: true;
      offerDraft: false;
      mode: Mode;
      history?: 'push' | 'replace' | 'none';
    },
    post: PostDetail
  ) => Promise<boolean>;
  setWorkspaceId: Dispatch<SetStateAction<string>>;
  workspaceIdRef: RefObject<string>;
  setView: (view: 'notes') => void;
};

/**
 * Offering, merging, applying and resuming local drafts. Called on every
 * render of the notes app with that render's state; the state itself lives in
 * useDraftRecovery and the editor.
 */
export function createDraftActions({
  recovery,
  inputVersionRef,
  selectionRequestRef,
  dirtyRef,
  savingRef,
  snapshotOf,
  setSelectedPath,
  currentRef,
  setPreviewUrl,
  writeEntry,
  setError,
  setSaveError,
  baseSnapshotRef,
  savedFormRef,
  setRetryableSave,
  revisionRef,
  setForm,
  setMarkdown,
  loadIntoEditor,
  visualInvalid,
  setSyntaxError,
  setMode,
  modeRef,
  activeRef,
  setDirty,
  setStatus,
  dirty,
  editorDocumentRef,
  setRecentUploads,
  setConflict,
  setRefreshError,
  uploadingRef,
  selectionLoadingRef,
  workspaces,
  displayedEntryRef,
  latestMarkdownRef,
  writeDraftRef,
  selectPost,
  setWorkspaceId,
  workspaceIdRef,
  setView,
}: DraftActionDeps) {
  const {
    drafts,
    draftSessionId,
    predecessorSession,
    setDraftOffer,
    draftPageRef,
    pendingNoteSaveRef,
    mergeDraftRef,
    recoveryModeRef,
    setDraftNotice,
    draftOffer,
    setDraftCompareOpen,
    updateRecoveryMode,
    retainDraftOnWriteRef,
    updateMergeDraft,
    setMergeOpen,
    setMergeError,
    updateRecoveryCopy,
    setRecoveryNotice,
    restoredDraftsRef,
  } = recovery;
  const offerDraft = async (post: PostDetail, request: number) => {
    const inputVersion = inputVersionRef.current;
    const [all, gone] = await Promise.all([
      drafts.list().catch(() => []),
      draftWriterGone(),
    ]);
    const saved = {
      id: post.id,
      revision: post.revision,
      markdown: post.markdown,
      form: getFormState(post) as unknown as Record<string, unknown>,
    };
    for (const old of obsoleteDrafts(all, saved))
      if (old.session === draftSessionId) void drafts.deleteIf(old);
    if (request !== selectionRequestRef.current) return;
    const decision = decideDraft(
      all,
      saved,
      draftSessionId,
      predecessorSession,
      gone && drafts.isPersistent?.() !== false
        ? (session) => !session.startsWith('retained:') && gone(session)
        : undefined
    );
    if (decision.action === 'restore') {
      const source = decision.draft;
      if (request !== selectionRequestRef.current) return;
      if (
        !dirtyRef.current &&
        !savingRef.current &&
        inputVersion === inputVersionRef.current
      ) {
        applyDraft(source, false);
      } else
        setDraftOffer({
          draft: source,
          stale: source.baseRevision !== post.revision,
          others: 0,
        });
    } else if (decision.action === 'offer') {
      const source = decision.draft;
      const unchanged = () =>
        request === selectionRequestRef.current &&
        inputVersion === inputVersionRef.current &&
        !dirtyRef.current &&
        !savingRef.current &&
        draftPageRef.current === source.page &&
        pendingNoteSaveRef.current === undefined &&
        mergeDraftRef.current === undefined &&
        recoveryModeRef.current === undefined;
      try {
        if (
          source.session === draftSessionId &&
          decision.stale &&
          isNoteConflictSnapshot(source.base) &&
          unchanged()
        ) {
          // Read by stable identity, not the draft's possibly renamed path.
          const { post: latest } = await fetchJson<{ post: PostDetail }>(
            `/api/workspace/page?id=${encodeURIComponent(source.page)}`,
            { signal: AbortSignal.timeout(30000) }
          );
          if (!unchanged() || !isNoteConflictSnapshot(source.base)) return;
          const baseForm = getFormState({
            frontmatter: source.base.frontmatter,
            workspaceId: source.workspaceId,
            path: source.path,
          });
          const localForm = { ...baseForm, ...source.form } as FormState;
          const merged = planDraftResume(
            source,
            draftSessionId,
            {
              id: latest.id,
              workspaceId: latest.workspaceId,
              snapshot: snapshotOf(latest),
            },
            {
              revision: source.baseRevision ?? '',
              markdown: source.markdown,
              frontmatter: projectConflictFrontmatter(
                source.base.frontmatter,
                changedFrontmatter(
                  buildFrontmatter(localForm),
                  buildFrontmatter(baseForm)
                )
              ),
            }
          );
          if (merged) {
            parseKnowledge(
              merged.markdown,
              latest.path.endsWith('.md') ? 'md' : 'mdx'
            );
            const next: NoteDraft = {
              ...source,
              base: snapshotOf(latest),
              baseRevision: latest.revision,
              path: latest.path,
              markdown: merged.markdown,
              form: getFormState({
                ...latest,
                frontmatter: merged.frontmatter,
              }) as unknown as Record<string, unknown>,
              updatedAt: new Date().toISOString(),
              version: uniqueId(),
            };
            const backupSession = `retained:resume:${uniqueId()}`;
            const backup: NoteDraft = {
              ...structuredClone(source),
              key: draftKey(source.page, backupSession),
              session: backupSession,
              retained: true,
              version: uniqueId(),
            };
            if (await persistDraftResume(drafts, source, next, backup)) {
              if (!unchanged()) return; // Backup survives navigation or concurrent input.
              applyDraft(next, false);
              setSelectedPath(latest.path);
              currentRef.current.selectedPath = latest.path;
              setPreviewUrl(latest.previewUrl);
              writeEntry(
                { workspaceId: latest.workspaceId, path: latest.path },
                'replace'
              );
              setDraftNotice('已安全接續此分頁草稿，並合併其他連線的修改');
              // The merged draft is now durable and contains the original edits.
              await drafts.deleteIf(backup);
              return;
            }
            if (unchanged())
              setDraftNotice('續作草稿未能可靠保存，原內容仍保留，未自動儲存');
          }
        }
      } catch {
        if (unchanged())
          setDraftNotice('無法安全接續草稿，請比較版本或另存；雙方內容皆保留');
      }
      // Plain drafts get a summary of both sides; one that holds no edits of
      // its own (e.g. the editor only normalized the source) is dropped.
      const plain =
        source.retained !== true &&
        source.offlineEdit === undefined &&
        source.pendingSave === undefined &&
        source.mergeDraft === undefined &&
        source.recoveryCopy === undefined;
      let comparison: DraftComparison | undefined;
      if (plain)
        try {
          comparison = compareDraft(
            source.base,
            draftLocalSnapshot(source, post),
            snapshotOf(post)
          );
        } catch {
          comparison = undefined;
        }
      if (
        comparison?.noEdits &&
        unchanged() &&
        (await drafts.deleteIf(source))
      ) {
        if (decision.others > 0)
          setDraftNotice(
            `另有 ${decision.others} 份其他分頁的草稿，可在「本機草稿」檢查`
          );
        return;
      }
      if (request === selectionRequestRef.current)
        setDraftOffer({ ...decision, comparison, post });
    }
  };
  /** The draft's edits as a source snapshot, projected like a save would. */
  const draftLocalSnapshot = (
    source: NoteDraft,
    post: PostDetail
  ): NoteConflictSnapshot => {
    const start = isNoteConflictSnapshot(source.base)
      ? source.base
      : snapshotOf(post);
    const baseForm = getFormState({
      frontmatter: start.frontmatter,
      workspaceId: source.workspaceId,
      path: source.path,
    });
    const localForm = { ...baseForm, ...source.form } as FormState;
    return {
      revision: source.baseRevision ?? '',
      markdown: source.markdown,
      frontmatter: projectConflictFrontmatter(
        start.frontmatter,
        changedFrontmatter(
          buildFrontmatter(localForm),
          buildFrontmatter(baseForm)
        )
      ),
    };
  };
  /** Load the merged result as unsaved edits on the latest server version. */
  const mergeOfferedDraft = () => {
    const offer = draftOffer;
    const merged = offer?.comparison?.merged;
    const latest = offer?.post;
    if (!offer || !merged || !latest || latest.revision !== merged.revision)
      return;
    try {
      parseKnowledge(
        merged.markdown,
        latest.path.endsWith('.md') ? 'md' : 'mdx'
      );
    } catch (err) {
      setError(
        `合併結果無法解析，草稿未變更：${err instanceof Error ? err.message : String(err)}`
      );
      return;
    }
    setDraftCompareOpen(false);
    applyDraft(
      {
        ...offer.draft,
        // If the server moves again before saving, the usual conflict
        // review takes over from this new base.
        base: snapshotOf(latest),
        baseRevision: latest.revision,
        path: latest.path,
        markdown: merged.markdown,
        form: getFormState({
          ...latest,
          frontmatter: merged.frontmatter,
        }) as unknown as Record<string, unknown>,
        updatedAt: new Date().toISOString(),
      },
      true
    );
    setDraftNotice('已把本機草稿合併到最新版本');
  };
  const applyDraft = (draft: NoteDraft, asked: boolean) => {
    updateRecoveryMode(
      !draft.page.startsWith('new:') && !draft.baseRevision
        ? {
            id: draft.page,
            path: draft.path,
            baseRevision: undefined,
            reason: 'unbased',
          }
        : undefined
    );
    retainDraftOnWriteRef.current = false;
    setDraftOffer(null);
    updateMergeDraft(draft.mergeDraft);
    setMergeOpen(draft.mergeDraft !== undefined);
    setMergeError('');
    updateRecoveryCopy(draft.recoveryCopy);
    setRecoveryNotice(
      hasUnconfirmedRecoveryCopy(draft.recoveryCopy)
        ? isNoteRecoveryCopy(draft.recoveryCopy)
          ? '有一筆私人另存尚未確認，可在版本比較中重試同一筆另存。'
          : '復原紀錄格式不相容，不能猜測重送；目前內容仍保留，請先複製備份。'
        : ''
    );
    if (hasUnconfirmedRecoveryCopy(draft.recoveryCopy))
      setSaveError('私人另存尚未確認；請開啟版本比較重試，原內容仍保留。');
    baseSnapshotRef.current = draft.base;
    if (
      isNoteConflictSnapshot(draft.base) &&
      draft.base.revision === draft.baseRevision
    )
      savedFormRef.current = getFormState({
        frontmatter: draft.base.frontmatter,
        workspaceId: draft.workspaceId,
        path: draft.path,
      });
    const ancestors = Array.isArray(draft.restoredFrom)
      ? draft.restoredFrom.filter(
          (item) =>
            item &&
            typeof item.key === 'string' &&
            typeof item.version === 'string'
        )
      : [];
    restoredDraftsRef.current = [
      ...new Map(
        [
          ...ancestors,
          ...(draft.session !== draftSessionId &&
          typeof draft.version === 'string'
            ? [{ key: draft.key, version: draft.version }]
            : []),
        ].map((item) => [item.key, item])
      ).values(),
    ];
    pendingNoteSaveRef.current = draft.pendingSave;
    setRetryableSave(
      isPendingNoteSave(draft.pendingSave) &&
        draft.pendingSave.page === draft.page
    );
    if (draft.pendingSave !== undefined) {
      const valid =
        isPendingNoteSave(draft.pendingSave) &&
        draft.pendingSave.page === draft.page;
      // Offline it is simply waiting (the banner counts it); the send on
      // reconnect reports a real failure.
      if (!(valid && (isServingOffline() || !navigator.onLine)))
        setSaveError(
          valid
            ? '有一筆儲存尚未確認；請先重試核對原請求，後續修改仍保留。'
            : '待確認儲存紀錄格式不相容，草稿仍保留；請先複製目前內容備份。'
        );
    }
    // Keep the draft's base so a changed server version surfaces as a conflict.
    if (draft.baseRevision) revisionRef.current = draft.baseRevision;
    const restoredForm = {
      ...EMPTY_FORM,
      ...(savedFormRef.current ?? {}),
      ...draft.form,
      workspaceId: draft.workspaceId,
    } as FormState;
    currentRef.current = {
      markdown: draft.markdown,
      form: restoredForm,
      selectedPath: currentRef.current.selectedPath,
    };
    dirtyRef.current = true;
    setForm(restoredForm);
    setMarkdown(draft.markdown);
    // Invalid MDX comes back in source mode with its error, never saved as is.
    let loaded = false;
    try {
      parseKnowledge(draft.markdown, draft.path.endsWith('.md') ? 'md' : 'mdx');
      loaded = loadIntoEditor(draft.markdown, draft.path);
    } catch (err) {
      visualInvalid.current = true;
      setSyntaxError(err instanceof Error ? err.message : String(err));
    }
    setMode(loaded ? 'visual' : 'markdown');
    modeRef.current = loaded ? 'visual' : 'markdown';
    activeRef.current = true;
    setDirty(true);
    const notice = asked ? '已還原本機草稿' : '已還原此分頁未儲存的內容';
    setStatus(notice);
    setDraftNotice(notice);
  };
  const restoreNewDraft = (draft: NoteDraft, confirmed = false) => {
    if (
      !confirmed &&
      dirty &&
      !window.confirm('尚有未儲存內容。確定開啟另一份草稿？')
    )
      return;
    selectionRequestRef.current++;
    editorDocumentRef.current++;
    revisionRef.current = undefined;
    draftPageRef.current = draft.page;
    savedFormRef.current = null;
    setSelectedPath('');
    setPreviewUrl('');
    setRecentUploads([]);
    setConflict(false);
    setError('');
    setSaveError('');
    setRefreshError('');
    applyDraft({ ...draft, baseRevision: undefined }, true);
  };
  const resumeLocalDraft = async (draft: NoteDraft, signal: AbortSignal) => {
    if (
      savingRef.current ||
      uploadingRef.current ||
      selectionLoadingRef.current
    )
      throw new Error('正在儲存、上傳或開啟文件，請完成後再載入草稿。');
    if (
      typeof draft.markdown !== 'string' ||
      !draft.form ||
      typeof draft.form.title !== 'string'
    )
      throw new Error('草稿內容格式不相容，請先下載完整備份，不猜測載入。');
    if (draft.offlineEdit !== undefined && !isOfflineEditDraft(draft))
      throw new Error('離線草稿格式不相容，請先下載完整備份，不猜測載入。');
    if (pendingOfflineAttachments(draft))
      throw new Error(
        '離線附件尚未全部確認，請先回離線草稿完成上傳，或下載備份。'
      );
    if (!workspaces.some((workspace) => workspace.id === draft.workspaceId))
      throw new Error('草稿所屬工作區不存在，請先備份並檢查工作區設定。');
    if (
      dirtyRef.current &&
      !window.confirm(
        '載入另一份本機草稿？目前編輯內容會先保留在此裝置，不會自動發布。'
      )
    )
      return false;
    // Resuming an entry reached with Back/Forward replaces that entry so the
    // forward stack survives the explicit review.
    const resumeHistory = displayedEntryRef.current?.draft ? 'replace' : 'push';
    const selection = selectionRequestRef.current;
    const signature = draftSignature(
      latestMarkdownRef.current(),
      currentRef.current.form
    );
    const checkContext = () => {
      signal.throwIfAborted();
      if (
        selection !== selectionRequestRef.current ||
        savingRef.current ||
        uploadingRef.current ||
        signature !==
          draftSignature(latestMarkdownRef.current(), currentRef.current.form)
      )
        throw new Error('目前文件或儲存狀態已變更，未載入草稿，請重新確認。');
    };
    const checkRecord = async () => {
      const current = (await drafts.list()).filter(
        (item) => item.key === draft.key
      );
      checkContext();
      if (
        !current.length ||
        current.some((item) => !sameDraftSnapshot(item, draft))
      )
        throw new Error(
          '選定草稿已變更或移除，未載入舊快照；請重新讀取後再選取。'
        );
    };
    await checkRecord();
    if (
      dirtyRef.current ||
      pendingNoteSaveRef.current !== undefined ||
      mergeDraftRef.current !== undefined
    )
      await retainDraftBeforeSave(
        writeDraftRef.current(latestMarkdownRef.current())
      );
    await checkRecord();
    let post: PostDetail | undefined;
    if (!draft.page.startsWith('new:')) {
      const response = await fetch(
        `/api/workspace/page?id=${encodeURIComponent(draft.page)}`,
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        }
      );
      const payload = await response.json();
      if (response.ok) {
        const candidate = payload.post as Partial<PostDetail> | undefined;
        if (
          !candidate ||
          typeof candidate.id !== 'string' ||
          typeof candidate.path !== 'string' ||
          !/\.mdx?$/.test(candidate.path) ||
          typeof candidate.markdown !== 'string' ||
          typeof candidate.workspaceId !== 'string' ||
          typeof candidate.previewUrl !== 'string' ||
          typeof candidate.revision !== 'string' ||
          !/^[a-f0-9]{64}$/.test(candidate.revision) ||
          !candidate.frontmatter ||
          typeof candidate.frontmatter !== 'object' ||
          Array.isArray(candidate.frontmatter)
        )
          throw new Error('伺服器來源資料不完整，未變更目前文件；草稿仍保留。');
        post = payload.post as PostDetail;
        if (post.id !== draft.page)
          throw new Error('來源身分不符，未載入其他筆記。');
      } else if (response.status !== 404)
        throw new Error(
          `${response.status}: ${payload.error ?? '無法核對來源，草稿仍保留。'}`
        );
    }
    await checkRecord();
    if (draft.offlineEdit !== undefined && post?.frontmatter.locked)
      throw new Error(
        '來源筆記已鎖定，未同步離線草稿；內容仍保留，可先下載備份。'
      );
    if (
      post &&
      !post.frontmatter.deletedAt &&
      post.workspaceId === draft.workspaceId
    ) {
      if (
        !(await selectPost(
          post.path,
          {
            confirmed: true,
            offerDraft: false,
            mode: 'markdown',
            history: resumeHistory,
          },
          post
        ))
      )
        throw new Error('來源無法開啟，草稿仍保留。');
      applyDraft(draft, true);
      if (
        draft.baseRevision &&
        draft.baseRevision !== post.revision &&
        draft.pendingSave === undefined
      ) {
        setConflict(true);
        setError('來源版本與草稿基準不同，請比較後合併或另存，不會自動覆寫。');
      }
    } else {
      selectionRequestRef.current++;
      editorDocumentRef.current++;
      activeRef.current = true;
      selectionLoadingRef.current = 0;
      draftPageRef.current = draft.page;
      revisionRef.current = draft.baseRevision;
      savedFormRef.current = null;
      setSelectedPath('');
      currentRef.current = {
        markdown: '',
        form: { ...EMPTY_FORM, workspaceId: draft.workspaceId },
        selectedPath: '',
      };
      setPreviewUrl('');
      setRecentUploads([]);
      setConflict(false);
      setError('');
      setSaveError('');
      setRefreshError('');
      applyDraft(draft, true);
      setMergeOpen(false);
      if (!draft.page.startsWith('new:')) {
        updateRecoveryMode({
          id: draft.page,
          path: draft.path,
          baseRevision: draft.baseRevision,
          reason: !post
            ? 'missing'
            : post.frontmatter.deletedAt
              ? 'trash'
              : 'moved',
        });
        setMode('markdown');
        modeRef.current = 'markdown';
      }
      setWorkspaceId(draft.workspaceId);
      workspaceIdRef.current = draft.workspaceId;
      localStorage.setItem('notes-workspace', draft.workspaceId);
      setView('notes');
      writeEntry({ workspaceId: draft.workspaceId, path: '' }, resumeHistory);
    }
    // Persist into this tab's mutable slot; other sessions stay separate.
    await retainDraftBeforeSave(
      writeDraftRef.current(latestMarkdownRef.current())
    );
    if (!signal.aborted && recoveryModeRef.current) {
      writeEntry(
        {
          workspaceId: draft.workspaceId,
          path: currentRef.current.selectedPath,
          draft: draftKey(draft.page, draftSessionId),
        },
        'replace'
      );
    }
    return true;
  };
  return {
    offerDraft,
    mergeOfferedDraft,
    applyDraft,
    restoreNewDraft,
    resumeLocalDraft,
  };
}
