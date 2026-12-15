import { downloadOfflinePage } from './offline-download';
import { listOfflinePages } from './offline-store';
import { syncOfflineEdits } from './offline-sync';

type Listed = {
  id: string;
  revision: string;
  deletedAt?: unknown;
  template?: unknown;
};

/** Pages whose offline copy is missing or older than the server's revision. */
export function pagesToMirror(posts: Listed[], copies: Map<string, string>) {
  return posts.filter(
    (post) =>
      !post.deletedAt && !post.template && copies.get(post.id) !== post.revision
  );
}

/**
 * Keeps a text copy of every note on this device so the app can open and edit
 * any note offline. Attachments stay opt-in per page (the workspace holds
 * hundreds of MB); a page already downloaded with attachments keeps them.
 */
export async function mirrorAllPages(signal: AbortSignal) {
  if (!window.isSecureContext || !navigator.onLine) return;
  const response = await fetch('/api/workspace/pages', {
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return;
  const { posts } = (await response.json()) as { posts: Listed[] };
  const copies = await listOfflinePages();
  const revisions = new Map(copies.map((copy) => [copy.id, copy.revision]));
  const withAssets = new Set(
    copies.filter((copy) => copy.assets.length).map((copy) => copy.id)
  );
  for (const post of pagesToMirror(posts, revisions)) {
    if (signal.aborted || !navigator.onLine) return;
    // shortcut: one failed page (too large, edited mid-download) is retried next round, not reported.
    await downloadOfflinePage(post.id, signal, () => {}, {
      assets: withAssets.has(post.id),
    }).catch(() => {});
  }
}

/** Sync offline edits and mirror now, whenever the device comes back online, and every 10 minutes. */
export function startOfflineMirror() {
  const controller = new AbortController();
  let running = false;
  const run = () => {
    if (running || document.visibilityState !== 'visible') return;
    running = true;
    // Send offline edits first so the refreshed copies include them.
    void syncOfflineEdits()
      .catch(() => 0)
      .then(() => mirrorAllPages(controller.signal))
      .catch(() => {})
      .finally(() => {
        running = false;
      });
  };
  const first = window.setTimeout(run, 5000);
  const timer = window.setInterval(run, 10 * 60 * 1000);
  window.addEventListener('online', run);
  return () => {
    controller.abort();
    clearTimeout(first);
    clearInterval(timer);
    window.removeEventListener('online', run);
  };
}
