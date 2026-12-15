type PwaNotice = 'update' | 'unavailable';

/** User-chosen update: activate the waiting shell, then reload this window. Unsent text resumes from notes-drafts. */
export async function applyNotesUpdate() {
  const waiting = (await navigator.serviceWorker.getRegistration('/'))?.waiting;
  if (!waiting) return window.location.reload();
  // statechange, not controllerchange: a window the old worker never controlled gets no controllerchange.
  waiting.addEventListener('statechange', () => {
    if (waiting.state === 'activated') window.location.reload();
  });
  waiting.postMessage('notes-skip-waiting');
}

/** Updates wait for every old tab to close. Never reload an editor or clear drafts. */
export function registerNotesPwa(notify: (notice: PwaNotice) => void) {
  if (!window.isSecureContext || !('serviceWorker' in navigator))
    return () => {};
  let disposed = false;
  let registration: ServiceWorkerRegistration | undefined;
  const workers = new Map<ServiceWorker, () => void>();
  const inspect = () => {
    if (disposed || !registration) return;
    if (registration.waiting) notify('update');
    const worker = registration.installing;
    if (!worker || workers.has(worker)) return;
    const changed = () => {
      if (disposed) return;
      if (worker.state === 'installed' && registration?.active)
        notify('update');
      if (worker.state === 'redundant' && !registration?.active)
        notify('unavailable');
    };
    workers.set(worker, changed);
    worker.addEventListener('statechange', changed);
  };
  const update = () => {
    if (!disposed && document.visibilityState === 'visible')
      void registration?.update().catch(() => {});
  };
  void navigator.serviceWorker
    .register('/notes-sw.js', { scope: '/', updateViaCache: 'none' })
    .then((value) => {
      if (disposed) return;
      registration = value;
      inspect();
      value.addEventListener('updatefound', inspect);
      document.addEventListener('visibilitychange', update);
      window.addEventListener('online', update);
    })
    .catch(() => {
      if (!disposed) notify('unavailable');
    });
  return () => {
    disposed = true;
    registration?.removeEventListener('updatefound', inspect);
    for (const [worker, changed] of workers)
      worker.removeEventListener('statechange', changed);
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('online', update);
  };
}
