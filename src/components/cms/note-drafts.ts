import { hasUnconfirmedRecoveryCopy } from './note-recovery';
import type { OfflineAttachmentManifest } from './offline-attachments';
import { isPendingNoteSave } from './pending-note-save';

/**
 * Unsaved note drafts kept on this device until the server confirms a save.
 * One record per page per tab session, so two tabs never overwrite each other.
 */
export type NoteDraft = {
  key: string;
  /** Stable page ID, or `new:<id>` for a note that was never saved. */
  page: string;
  session: string;
  workspaceId: string;
  path: string;
  /** Server revision the edits started from; undefined for new notes. */
  baseRevision?: string;
  /** Raw original source for three-way review; unknown future shapes stay intact. */
  base?: unknown;
  markdown: string;
  form: Record<string, unknown>;
  updatedAt: string;
  version?: string;
  restoredFrom?: { key: string; version: string }[];
  /** Original immutable request awaiting acknowledgement, possibly from a future version. */
  pendingSave?: unknown;
  /** Independent private-copy request; never replaces the original save receipt. */
  recoveryCopy?: unknown;
  /** Unapplied manual merge, including future formats which must remain recoverable. */
  mergeDraft?: unknown;
  /** Explicitly kept after adopting disk: offer recovery, never restore automatically. */
  retained?: boolean;
  /** Offline edits require explicit source review before normal saving. */
  offlineEdit?: unknown;
  offlineAttachments?: OfflineAttachmentManifest;
  /** A note created on the offline screen; synced automatically, not listed with unsaved new drafts. */
  offlineNew?: unknown;
};

export type DraftStore = {
  isPersistent?: () => boolean;
  put(draft: NoteDraft): Promise<void>;
  /** Durable-only creation, never replace an existing writer slot. */
  createIfAbsent?(draft: NoteDraft): Promise<boolean>;
  delete(key: string): Promise<void>;
  deleteIf(draft: NoteDraft): Promise<boolean>;
  /** Replace this exact owned snapshot; never overwrite a newer draft. */
  replaceIf(draft: NoteDraft, next: NoteDraft): Promise<boolean>;
  /** keepSource makes a read-only predecessor backup without moving its active slot. */
  archiveIf(
    draft: NoteDraft,
    next: NoteDraft,
    keepSource?: boolean
  ): Promise<boolean>;
  list(): Promise<NoteDraft[]>;
};

export const draftKey = (page: string, session: string) => `${page}|${session}`;

export {
  draftRecoverySession,
  draftSession,
  draftWriterGone,
} from './draft-session';

export type DraftDecision =
  | { action: 'none' }
  /** Same tab, same server version: restore silently, as a reload would expect. */
  | { action: 'restore'; draft: NoteDraft }
  /** Ask first; `stale` means the server changed after the draft began. */
  | { action: 'offer'; draft: NoteDraft; stale: boolean; others: number };

const sameContent = (
  draft: NoteDraft,
  page: { markdown: string; form: Record<string, unknown> }
) =>
  draft.markdown === page.markdown &&
  JSON.stringify(draft.form) === JSON.stringify(page.form);

export function decideDraft(
  drafts: NoteDraft[],
  page: {
    id: string;
    revision: string;
    markdown: string;
    form: Record<string, unknown>;
  },
  session: string,
  recoverySession?: string,
  /** True when no live document owns that session (e.g. iOS killed the app). */
  orphaned?: (session: string) => boolean
): DraftDecision {
  const relevant = drafts
    .filter(
      (draft) =>
        draft.page === page.id &&
        (draft.retained ||
          draft.mergeDraft !== undefined ||
          draft.pendingSave !== undefined ||
          hasUnconfirmedRecoveryCopy(draft.recoveryCopy) ||
          !sameContent(draft, page))
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (!relevant.length) return { action: 'none' };
  const own =
    relevant.find((draft) => draft.session === session) ??
    relevant.find((draft) => draft.session === recoverySession);
  // A lone draft whose writer is gone is resumed like our own instead of
  // waiting behind an offer the user may never notice.
  const resumable =
    own?.session === session
      ? own
      : relevant.length === 1 && orphaned?.(relevant[0].session)
        ? relevant[0]
        : undefined;
  if (
    resumable &&
    !resumable.retained &&
    resumable.offlineEdit === undefined &&
    resumable.mergeDraft === undefined &&
    resumable.recoveryCopy === undefined &&
    (resumable.pendingSave === undefined ||
      (isPendingNoteSave(resumable.pendingSave) &&
        resumable.pendingSave.page === page.id &&
        resumable.pendingSave.form.workspaceId === resumable.workspaceId)) &&
    (resumable.pendingSave !== undefined ||
      resumable.baseRevision === page.revision)
  )
    return { action: 'restore', draft: resumable };
  const draft = own ?? relevant[0];
  return {
    action: 'offer',
    draft,
    stale: draft.baseRevision !== page.revision,
    others: relevant.length - 1,
  };
}

/** Drafts already saved with identical content can be dropped. */
export function obsoleteDrafts(
  drafts: NoteDraft[],
  page: { id: string; markdown: string; form: Record<string, unknown> }
) {
  return drafts.filter(
    (draft) =>
      draft.page === page.id &&
      !draft.retained &&
      draft.offlineEdit === undefined &&
      draft.mergeDraft === undefined &&
      draft.pendingSave === undefined &&
      !hasUnconfirmedRecoveryCopy(draft.recoveryCopy) &&
      sameContent(draft, page)
  );
}

export function memoryDraftStore(): DraftStore {
  const items = new Map<string, NoteDraft>();
  return {
    isPersistent: () => false,
    async put(draft) {
      items.set(draft.key, structuredClone(draft));
    },
    async delete(key) {
      items.delete(key);
    },
    async deleteIf(draft) {
      if (JSON.stringify(items.get(draft.key)) !== JSON.stringify(draft))
        return false;
      return items.delete(draft.key);
    },
    async replaceIf(draft, next) {
      if (
        next.key !== draft.key ||
        next.session !== draft.session ||
        next.page !== draft.page
      )
        throw new Error('Draft continuation must keep its owner and page');
      if (JSON.stringify(items.get(draft.key)) !== JSON.stringify(draft))
        return false;
      items.set(next.key, structuredClone(next));
      return true;
    },
    async archiveIf(draft, next, keepSource = false) {
      if (
        next.key === draft.key ||
        next.page !== draft.page ||
        next.session === draft.session ||
        next.key !== draftKey(next.page, next.session) ||
        !next.retained
      )
        throw new Error(
          'Draft archive must have a separate key on the same page'
        );
      if (JSON.stringify(items.get(draft.key)) !== JSON.stringify(draft))
        return false;
      if (items.has(next.key)) return false;
      items.set(next.key, structuredClone(next));
      if (!keepSource) items.delete(draft.key);
      return true;
    },
    async list() {
      return [...items.values()].map((draft) => structuredClone(draft));
    },
  };
}

/** Below retainDraftBeforeSave's 5 s, so a hung store falls back in time. */
export const DRAFT_STORE_TIMEOUT_MS = 3000;

/** IndexedDB store; falls back to memory when the browser refuses storage. */
export function browserDraftStore(): DraftStore {
  if (typeof indexedDB === 'undefined') return memoryDraftStore();
  let opened: Promise<IDBDatabase> | undefined;
  const database = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('notes-drafts', 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore('drafts', { keyPath: 'key' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opened;
  };
  const transact = async <T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>
  ) => {
    const db = await database();
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('drafts', mode);
      const request = action(transaction.objectStore('drafts'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  };
  // iOS home-screen apps can wake with a dead IndexedDB connection whose
  // requests never settle; give up after a while and reopen next time, so the
  // memory fallback takes over instead of blocking saves.
  const run = async <T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>
  ) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        transact(mode, action),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            opened = undefined;
            reject(new Error('IndexedDB did not respond'));
          }, DRAFT_STORE_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  const fallback = memoryDraftStore();
  let persistent = true;
  return {
    isPersistent: () => persistent,
    async put(draft) {
      await run('readwrite', (store) => store.put(draft))
        .then(() => {
          persistent = true;
        })
        .catch(() => {
          persistent = false;
          return fallback.put(draft);
        });
    },
    async createIfAbsent(draft) {
      return database()
        .then(
          (db) =>
            new Promise<boolean>((resolve, reject) => {
              const tx = db.transaction('drafts', 'readwrite');
              const store = tx.objectStore('drafts');
              const request = store.get(draft.key);
              let created = false;
              request.onsuccess = () => {
                if (request.result !== undefined) return;
                try {
                  store.put(draft);
                  created = true;
                } catch (error) {
                  tx.abort();
                  reject(error);
                }
              };
              tx.oncomplete = () => {
                persistent = true;
                resolve(created);
              };
              tx.onabort = () => reject(tx.error);
              tx.onerror = () => reject(tx.error);
            })
        )
        .catch(() => {
          persistent = false;
          return false;
        });
    },
    async delete(key) {
      await Promise.all([
        run('readwrite', (store) => store.delete(key)).catch(() => {}),
        fallback.delete(key),
      ]);
    },
    async deleteIf(draft) {
      const removed = await database()
        .then(
          (db) =>
            new Promise<boolean>((resolve, reject) => {
              const transaction = db.transaction('drafts', 'readwrite');
              const store = transaction.objectStore('drafts');
              const request = store.get(draft.key);
              let deleted = false;
              request.onsuccess = () => {
                if (JSON.stringify(request.result) === JSON.stringify(draft)) {
                  store.delete(draft.key);
                  deleted = true;
                }
              };
              transaction.oncomplete = () => resolve(deleted);
              transaction.onerror = () => reject(transaction.error);
              transaction.onabort = () => reject(transaction.error);
            })
        )
        .catch(() => false);
      return (await fallback.deleteIf(draft)) || removed;
    },
    async replaceIf(draft, next) {
      if (
        next.key !== draft.key ||
        next.session !== draft.session ||
        next.page !== draft.page
      )
        throw new Error('Draft continuation must keep its owner and page');
      // Continuation requires a durable transaction. A memory fallback cannot
      // authorize replacing the original or sending the merged text.
      return database()
        .then(
          (db) =>
            new Promise<boolean>((resolve, reject) => {
              const transaction = db.transaction('drafts', 'readwrite');
              const store = transaction.objectStore('drafts');
              const request = store.get(draft.key);
              let replaced = false;
              request.onsuccess = () => {
                if (JSON.stringify(request.result) !== JSON.stringify(draft))
                  return;
                try {
                  store.put(next);
                  replaced = true;
                } catch (error) {
                  transaction.abort();
                  reject(error);
                }
              };
              transaction.oncomplete = () => resolve(replaced);
              transaction.onerror = () => reject(transaction.error);
              transaction.onabort = () => reject(transaction.error);
            })
        )
        .catch(() => false);
    },
    async archiveIf(draft, next, keepSource = false) {
      if (
        next.key === draft.key ||
        next.page !== draft.page ||
        next.session === draft.session ||
        next.key !== draftKey(next.page, next.session) ||
        !next.retained
      )
        throw new Error(
          'Draft archive must have a separate key on the same page'
        );
      const replaced = await database()
        .then(
          (db) =>
            new Promise<boolean>((resolve, reject) => {
              const transaction = db.transaction('drafts', 'readwrite');
              const store = transaction.objectStore('drafts');
              const request = store.get(draft.key);
              let changed = false;
              request.onsuccess = () => {
                if (JSON.stringify(request.result) === JSON.stringify(draft)) {
                  const target = store.get(next.key);
                  target.onsuccess = () => {
                    if (target.result !== undefined) return;
                    try {
                      store.put(next);
                      if (!keepSource) store.delete(draft.key);
                      changed = true;
                    } catch (error) {
                      transaction.abort();
                      reject(error);
                    }
                  };
                }
              };
              transaction.oncomplete = () => resolve(changed);
              transaction.onerror = () => reject(transaction.error);
              transaction.onabort = () => reject(transaction.error);
            })
        )
        .catch(() => false);
      return (await fallback.archiveIf(draft, next, keepSource)) || replaced;
    },
    async list() {
      const stored = await run<NoteDraft[]>('readonly', (store) =>
        store.getAll()
      ).catch(() => {
        persistent = false;
        return [];
      });
      return [...stored, ...(await fallback.list())];
    },
  };
}
