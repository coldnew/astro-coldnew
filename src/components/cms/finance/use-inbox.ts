import { useCallback, useEffect, useState } from 'react';
import type { Shared } from './finance-types';
import type { Draft } from './SentenceEntry';

/** A sentence or receipt photo the server reads in the background (FIN-AI04). */
export type InboxItem = {
  id: string;
  text: string;
  photo: boolean;
  today: string;
  createdAt: string;
  status: 'queued' | 'working' | 'ready' | 'failed';
  drafts: Draft[];
  error: string;
  attempts: number;
  /** The last few readings: when, how long, the error, the model's reply. */
  log: { at: string; ms: number; error: string; reply: string }[];
};
export type Inbox = { items: InboxItem[]; reload: () => void };

/** 待確認, refreshed every few seconds while something is still being read. */
export function useInbox(call: Shared['call'], version: number): Inbox {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tick means reload
  useEffect(() => {
    let live = true;
    call<{ items: InboxItem[] }>('/inbox')
      .then((result) => live && setItems(result.items))
      // Without a finance model there is no 待確認; nothing to show.
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [call, version, tick]);
  const pending = items.some(
    (item) => item.status === 'queued' || item.status === 'working'
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: each refresh re-arms the next
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(reload, 4000);
    return () => clearTimeout(timer);
  }, [pending, items, reload]);
  // Back to the app after a while: catch up at once.
  useEffect(() => {
    const show = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', show);
    return () => document.removeEventListener('visibilitychange', show);
  }, [reload]);
  return { items, reload };
}
