import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DraftComparison } from './draft-offer';
import type { PostDetail } from './frontmatter-form';
import {
  browserDraftStore,
  draftRecoverySession,
  draftSession,
  type NoteDraft,
} from './note-drafts';

/**
 * Local-draft and recovery state of the notes app: the draft offered after a
 * reload, merge and recovery copies, recovery mode and unsaved new notes.
 * State only; the save and draft actions stay with the editor.
 */
export function useDraftRecovery() {
  const pendingNoteSaveRef = useRef<unknown>(undefined);
  const mergeDraftRef = useRef<unknown>(undefined);
  const [mergeDraft, setMergeDraft] = useState<unknown>(undefined);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeError, setMergeError] = useState('');
  const [mergeStoredId, setMergeStoredId] = useState('');
  const updateMergeDraft = (value: unknown) => {
    mergeDraftRef.current = value;
    setMergeDraft(value);
    setMergeStoredId('');
    if (value === undefined) setMergeOpen(false);
  };
  const retainDraftOnWriteRef = useRef(false);
  const recoveryCopyRef = useRef<unknown>(undefined);
  const [recoveryCopy, setRecoveryCopy] = useState<unknown>(undefined);
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const updateRecoveryCopy = (value: unknown) => {
    recoveryCopyRef.current = value;
    setRecoveryCopy(value);
  };
  const restoredDraftsRef = useRef<{ key: string; version: string }[]>([]);
  const drafts = useMemo(() => browserDraftStore(), []);
  const draftSessionId = useMemo(() => draftSession(), []);
  const predecessorSession = useMemo(() => draftRecoverySession(), []);
  /** Draft identity of the open page: its ID, or `new:<id>` before the first save. */
  const draftPageRef = useRef('');
  const [draftOffer, setDraftOffer] = useState<{
    draft: NoteDraft;
    stale: boolean;
    others: number;
    /** What the draft and the server each changed; absent for special drafts. */
    comparison?: DraftComparison;
    /** The server page the comparison was made against. */
    post?: PostDetail;
  } | null>(null);
  const [draftCompareOpen, setDraftCompareOpen] = useState(false);
  const [draftNotice, setDraftNotice] = useState('');
  const [localDraftsOpen, setLocalDraftsOpen] = useState(false);
  const [requestedDraftKey, setRequestedDraftKey] = useState(
    () => new URLSearchParams(window.location.search).get('draft') ?? undefined
  );
  const recoveryModeRef = useRef<
    | {
        id: string;
        path: string;
        baseRevision?: string;
        reason: 'missing' | 'unbased' | 'moved' | 'trash' | 'unverified';
      }
    | undefined
  >(undefined);
  const [recoveryMode, setRecoveryMode] =
    useState<typeof recoveryModeRef.current>();
  const updateRecoveryMode = (value: typeof recoveryModeRef.current) => {
    recoveryModeRef.current = value;
    setRecoveryMode(value);
  };
  useEffect(() => {
    if (requestedDraftKey) setLocalDraftsOpen(true);
  }, [requestedDraftKey]);
  const [localDraft, setLocalDraft] = useState<'idle' | 'stored' | 'failed'>(
    'idle'
  );
  const [unsavedNew, setUnsavedNew] = useState<NoteDraft[]>([]);
  const refreshUnsavedNew = useCallback(async () => {
    const all = await drafts.list().catch(() => []);
    setUnsavedNew(
      all
        .filter((draft) => draft.page.startsWith('new:') && !draft.offlineNew)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  }, [drafts]);
  return {
    pendingNoteSaveRef,
    mergeDraftRef,
    mergeDraft,
    mergeOpen,
    setMergeOpen,
    mergeError,
    setMergeError,
    mergeStoredId,
    setMergeStoredId,
    updateMergeDraft,
    retainDraftOnWriteRef,
    recoveryCopyRef,
    recoveryCopy,
    recoveryNotice,
    setRecoveryNotice,
    updateRecoveryCopy,
    restoredDraftsRef,
    drafts,
    draftSessionId,
    predecessorSession,
    draftPageRef,
    draftOffer,
    setDraftOffer,
    draftCompareOpen,
    setDraftCompareOpen,
    draftNotice,
    setDraftNotice,
    localDraftsOpen,
    setLocalDraftsOpen,
    requestedDraftKey,
    setRequestedDraftKey,
    recoveryModeRef,
    recoveryMode,
    updateRecoveryMode,
    localDraft,
    setLocalDraft,
    unsavedNew,
    setUnsavedNew,
    refreshUnsavedNew,
  };
}
