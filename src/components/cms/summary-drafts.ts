import { useEffect, useMemo, useRef, useState } from 'react';
import { summaryFingerprint } from '../../lib/page-notes.mjs';
import {
  browserDraftStore,
  draftKey,
  draftRecoverySession,
  draftSession,
  type NoteDraft,
} from './note-drafts';

type Proposal = {
  text: string;
  source: string;
  replacement: string;
  replacementSource: string;
};
export function useSummaryDraft(
  pageId: string,
  workspaceId: string,
  markdown: string
) {
  const store = useMemo(browserDraftStore, []);
  const session = useMemo(() => draftSession(), []);
  const predecessor = useMemo(() => draftRecoverySession(), []);
  const page = `summary:${workspaceId}:${pageId}`;
  const key = draftKey(page, session);
  const fingerprint = useMemo(() => summaryFingerprint(markdown), [markdown]);
  const [proposal, setProposal] = useState<Proposal>({
    text: '',
    source: fingerprint,
    replacement: '',
    replacementSource: fingerprint,
  });
  const [ready, setReady] = useState(false);
  const [offer, setOffer] = useState<NoteDraft>();
  const [recovered, setRecovered] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const latest = useRef({ proposal, ready });
  latest.current = { proposal, ready };
  useEffect(() => {
    let current = true;
    store
      .list()
      .then((drafts) => {
        if (!current) return;
        const matches = drafts
          .filter(
            (draft) =>
              draft.page === page && typeof draft.form.text === 'string'
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const own =
          matches.find((draft) => draft.session === session) ??
          matches.find(
            (draft) => !draft.retained && draft.session === predecessor
          );
        if (own) {
          setProposal(own.form as Proposal);
          setRecovered(true);
        } else setOffer(matches[0]);
        setReady(true);
      })
      .catch(() => {
        if (current) {
          setStorageError(true);
          setReady(true);
        }
      });
    return () => {
      current = false;
    };
  }, [store, page, session, predecessor]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: proposal changes schedule persistence; pagehide reads the latest value.
  useEffect(() => {
    const flush = () => {
      const value = latest.current;
      if (!value.ready) return;
      const operation =
        value.proposal.text || value.proposal.replacement
          ? store.put({
              key,
              page,
              session,
              workspaceId,
              path: '',
              markdown: '',
              form: value.proposal,
              updatedAt: new Date().toISOString(),
            })
          : store.delete(key);
      void operation
        .then(() => setStorageError(store.isPersistent?.() === false))
        .catch(() => setStorageError(true));
    };
    const timer = setTimeout(flush, 200);
    addEventListener('pagehide', flush);
    return () => {
      clearTimeout(timer);
      removeEventListener('pagehide', flush);
      flush();
    };
  }, [store, key, page, session, workspaceId, proposal]);
  return {
    ...proposal,
    ready,
    recovered,
    storageError,
    stale: Boolean(proposal.text) && proposal.source !== fingerprint,
    setText: (text: string, source?: string) =>
      setProposal((value) => ({
        ...value,
        text,
        source: source ?? value.source,
      })),
    setReplacement: (replacement: string) =>
      setProposal((value) => ({
        ...value,
        replacement,
        replacementSource: fingerprint,
      })),
    generated: (text: string) =>
      setProposal((value) =>
        value.text
          ? { ...value, replacement: text, replacementSource: fingerprint }
          : { ...value, text, source: fingerprint }
      ),
    adoptReplacement: () =>
      setProposal((value) => ({
        text: value.replacement,
        source: value.replacementSource,
        replacement: '',
        replacementSource: fingerprint,
      })),
    offer,
    restore: () => {
      if (offer) {
        setProposal(offer.form as Proposal);
        setRecovered(true);
        setOffer(undefined);
      }
    },
    dismissOffer: () => setOffer(undefined),
  };
}
