export type NotesPwaReadiness =
  | 'insecure'
  | 'unsupported'
  | 'missing'
  | 'installing'
  | 'ready'
  | 'waiting'
  | 'unavailable';

/** A same-origin registration may belong to another app. Never update it. */
export function isNotesRegistration(
  registration: ServiceWorkerRegistration | undefined,
  origin: string
) {
  const workers = [
    registration?.active,
    registration?.waiting,
    registration?.installing,
  ].filter((worker): worker is ServiceWorker => Boolean(worker));
  return (
    workers.length > 0 &&
    workers.every((worker) => worker.scriptURL === `${origin}/notes-sw.js`)
  );
}
export function notesPwaReadiness(
  secure: boolean,
  supported: boolean,
  registration: ServiceWorkerRegistration | undefined,
  origin: string
): NotesPwaReadiness {
  if (!secure) return 'insecure';
  if (!supported) return 'unsupported';
  if (!isNotesRegistration(registration, origin)) return 'missing';
  if (registration?.waiting) return 'waiting';
  if (registration?.installing) return 'installing';
  return registration?.active?.state === 'activated' ? 'ready' : 'missing';
}
