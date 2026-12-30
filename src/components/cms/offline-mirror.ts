import { downloadOfflinePage } from './offline-download';
import { uploadQueuedPhotos } from './offline-photos';
import { listOfflinePages, removeOfflinePages } from './offline-store';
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

/** Copies of pages deleted or trashed on the server: offline they would come back. */
export function pagesToForget(posts: Listed[], copies: string[]) {
  const live = new Set(
    posts.filter((post) => !post.deletedAt).map((post) => post.id)
  );
  return copies.filter((id) => !live.has(id));
}

/**
 * Keeps a text copy of every note on this device so the app can open and edit
 * any note offline. Attachments stay opt-in per page (the workspace holds
 * hundreds of MB); a page already downloaded with attachments keeps them.
 */
export async function mirrorAllPages(signal: AbortSignal) {
  if (!window.isSecureContext || !navigator.onLine) return;
  // Ids and revisions only: the full list would carry every note's text.
  const response = await fetch('/api/workspace/pages?markdown=0', {
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return;
  const { posts } = (await response.json()) as { posts: Listed[] };
  const copies = await listOfflinePages();
  const gone = pagesToForget(
    posts,
    copies.map((copy) => copy.id)
  );
  if (gone.length) await removeOfflinePages(gone);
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
  // 待辦's first view (all workspaces, open items), so it opens offline too
  // before it was ever opened online; read-copies.ts keeps the answer.
  await fetch('/api/workspace/index/tasks?', { cache: 'no-store', signal })
    .then((response) => response.text())
    .catch(() => {});
}

/** Sync offline edits and mirror now, whenever the device comes back online, and every 10 minutes. */
export function startOfflineMirror() {
  const controller = new AbortController();
  let running = false;
  const run = () => {
    if (running || document.visibilityState !== 'visible') return;
    running = true;
    // Send offline photos and edits first so the refreshed copies include them.
    void uploadQueuedPhotos()
      .catch(() => 0)
      .then(syncOfflineEdits)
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
  // iOS pauses the app in the background: photos left waiting go on as soon
  // as it is back on screen (only the photos, not the whole mirror round).
  const resume = () => {
    if (document.visibilityState === 'visible')
      void uploadQueuedPhotos().catch(() => 0);
  };
  document.addEventListener('visibilitychange', resume);
  // The iPhone app finished an upload: collect it so the photo leaves the queue.
  const collect = () => void uploadQueuedPhotos().catch(() => 0);
  window.addEventListener('app-uploaded', collect);
  return () => {
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('app-uploaded', collect);
    controller.abort();
    clearTimeout(first);
    clearInterval(timer);
    window.removeEventListener('online', run);
  };
}
