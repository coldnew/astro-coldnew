import { uniqueId } from './browser-utils';

type SessionStorage = Pick<Storage, 'getItem' | 'setItem'>;
const SESSION = 'notes-draft-session';
const HANDOFF = 'notes-draft-handoff';
type Handoff = { session: string; owner: string };
type Lease = { state: 'held' | 'busy' | 'unsupported'; release: () => void };
let activeSession: string | undefined;
let recoverySession: string | undefined;
let initialization: Promise<void> | undefined;

/** Browser-managed lifetime, including frozen tabs; never infer death from time. */
async function acquireLease(session: string): Promise<Lease> {
  if (!globalThis.navigator?.locks)
    return { state: 'unsupported', release() {} };
  let release = () => {};
  const lifetime = new Promise<void>((resolve) => {
    release = resolve;
  });
  return new Promise((resolve) => {
    void navigator.locks
      .request(
        `notes-draft-owner:${session}`,
        { ifAvailable: true },
        async (lock) => {
          resolve({ state: lock ? 'held' : 'busy', release });
          if (lock) await lifetime;
        }
      )
      .catch(() => resolve({ state: 'unsupported', release() {} }));
  });
}

export function canReuseDraftSession(
  previous: { owner?: string; leased?: boolean } | undefined,
  fresh: boolean,
  handoffOwner: string | undefined,
  lease: Lease['state']
) {
  if (lease === 'busy') return false;
  return (
    (!previous && fresh) ||
    (handoffOwner !== undefined && handoffOwner === previous?.owner) ||
    (lease === 'held' && previous?.leased === true)
  );
}

/** Synchronous for components, after the bootstrap has acquired ownership. */
export function draftSession(storage?: SessionStorage) {
  if (activeSession) return activeSession;
  try {
    const target = storage ?? globalThis.sessionStorage;
    const existing = target.getItem(SESSION);
    if (existing) return existing;
    const created = uniqueId();
    target.setItem(SESSION, created);
    return created;
  } catch {
    return `${uniqueId()}-volatile`;
  }
}
/** Read-only predecessor; it never authorizes writes to that namespace. */
export const draftRecoverySession = () => recoverySession;

/** Atomic ownership, with no heartbeat/expiry that a frozen tab could outlive. */
function acquire(
  candidate: string,
  owner: string,
  fresh: boolean,
  handoff?: Handoff,
  lease: Lease['state'] = 'unsupported'
) {
  return new Promise<string>((resolve, reject) => {
    let db: IDBDatabase | undefined;
    let transaction: IDBTransaction | undefined;
    let done = false;
    const finish = (value?: string, error?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      db?.close();
      if (error) reject(error);
      else resolve(value ?? uniqueId());
    };
    const timer = setTimeout(() => {
      try {
        transaction?.abort();
      } catch {
        /* It may have just committed. */
      }
      finish(undefined, new Error('Draft ownership timed out'));
    }, 5000);
    try {
      const request = indexedDB.open('notes-draft-owners', 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore('owners', { keyPath: 'session' });
      request.onerror = () =>
        finish(
          undefined,
          request.error ?? new Error('Draft ownership unavailable')
        );
      request.onsuccess = () => {
        db = request.result;
        if (done) {
          db.close();
          return;
        }
        db.onversionchange = () => db?.close();
        try {
          transaction = db.transaction('owners', 'readwrite');
        } catch (error) {
          finish(undefined, error);
          return;
        }
        const store = transaction.objectStore('owners');
        const current = store.get(candidate);
        let session = candidate;
        current.onsuccess = () => {
          const previous = current.result;
          // An unregistered legacy ID may still belong to an older live app.
          // Only this document's freshly generated ID or a proven release is reusable.
          if (
            !canReuseDraftSession(
              previous,
              fresh,
              handoff?.session === candidate ? handoff.owner : undefined,
              lease
            )
          )
            session = uniqueId();
          store.put({
            session,
            owner,
            leased: lease === 'held' && session === candidate,
          });
        };
        transaction.oncomplete = () => {
          finish(session);
        };
        transaction.onerror = () =>
          finish(
            undefined,
            transaction?.error ?? new Error('Draft ownership failed')
          );
        transaction.onabort = () =>
          finish(
            undefined,
            transaction?.error ?? new Error('Draft ownership aborted')
          );
      };
    } catch (error) {
      finish(undefined, error);
    }
  });
}

/** Fork synchronous annotation journals only inside this tab's storage copy. */
function copyAnnotationJournals(
  storage: Storage | undefined,
  from: string,
  to: string
) {
  if (!storage || from === to) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, index) =>
      storage.key(index)
    );
    for (const key of keys) {
      if (
        !key?.startsWith('notes-annotation-composer:') ||
        !key.endsWith(`|${from}`)
      )
        continue;
      const value = storage.getItem(key);
      if (value !== null)
        storage.setItem(`${key.slice(0, -from.length)}${to}`, value);
    }
  } catch {
    /* Durable originals remain in IndexedDB; existing memory warnings apply. */
  }
}

/** Must finish before mounting any editor/composer that reads or writes drafts. */
export function initializeDraftSession() {
  initialization ??= (async () => {
    let storage: Storage | undefined;
    let previous: string | null = null;
    let handoff: Handoff | undefined;
    try {
      storage = sessionStorage;
      previous = storage.getItem(SESSION);
      try {
        const value = JSON.parse(storage.getItem(HANDOFF) ?? 'null');
        if (
          typeof value?.session === 'string' &&
          typeof value.owner === 'string'
        )
          handoff = value;
      } catch {
        /* Invalid handoffs cannot authorize reuse. */
      }
      storage.removeItem(HANDOFF);
    } catch {
      /* Use a document-local namespace. */
    }
    const candidate = previous || uniqueId();
    const owner = uniqueId();
    let lease = await acquireLease(candidate);
    let session: string;
    try {
      session = await acquire(
        candidate,
        owner,
        !previous,
        handoff,
        lease.state
      );
    } catch {
      session = uniqueId();
    } // Never reuse an unproven shared writer slot.
    if (session !== candidate) {
      lease.release();
      lease = await acquireLease(session);
      try {
        // This document just created this namespace; register its lifetime lease.
        session = await acquire(
          session,
          owner,
          true,
          { session, owner },
          lease.state
        );
      } catch {
        lease.release();
        lease = { state: 'unsupported', release() {} };
        session = uniqueId();
      }
    }
    activeSession = session;
    recoverySession = previous && previous !== session ? previous : undefined;
    copyAnnotationJournals(storage, candidate, session);
    const remember = () => {
      try {
        window.sessionStorage.setItem(SESSION, session);
        window.sessionStorage.removeItem(HANDOFF);
      } catch {
        /* activeSession still isolates this document. */
      }
    };
    remember();
    window.addEventListener('pagehide', (event) => {
      if ((event as PageTransitionEvent).persisted) return;
      lease.release();
      // pagehide(non-persisted) means this document cannot resume from BFCache.
      // This one-use capability stays in this browsing context. Clones of a
      // live document have no handoff; concurrent copies consume it atomically.
      try {
        window.sessionStorage.setItem(
          HANDOFF,
          JSON.stringify({ session, owner })
        );
      } catch {
        /* A later load forks safely. */
      }
    });
    window.addEventListener('pageshow', remember);
  })();
  return initialization;
}
