import { hasUnconfirmedRecoveryCopy } from './note-recovery';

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
};

export type DraftStore = {
  isPersistent?: () => boolean;
  put(draft: NoteDraft): Promise<void>;
  delete(key: string): Promise<void>;
  deleteIf(draft: NoteDraft): Promise<boolean>;
  archiveIf(draft: NoteDraft, next: NoteDraft): Promise<boolean>;
  list(): Promise<NoteDraft[]>;
};

export const draftKey = (page: string, session: string) => `${page}|${session}`;

/** Per-tab session ID; survives reloads of the same tab, not new tabs. */
export function draftSession(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  try {
    const existing = storage.getItem('notes-draft-session');
    if (existing) return existing;
    const created = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    storage.setItem('notes-draft-session', created);
    return created;
  } catch {
    return `${Date.now().toString(36)}-volatile`;
  }
}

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
  session: string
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
  const own = relevant.find((draft) => draft.session === session);
  if (
    own &&
    !own.retained &&
    (own.mergeDraft !== undefined ||
      own.pendingSave !== undefined ||
      hasUnconfirmedRecoveryCopy(own.recoveryCopy) ||
      own.baseRevision === page.revision)
  )
    return { action: 'restore', draft: own };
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
    async archiveIf(draft, next) {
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
      items.delete(draft.key);
      return true;
    },
    async list() {
      return [...items.values()].map((draft) => structuredClone(draft));
    },
  };
}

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
  const run = async <T>(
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
    async archiveIf(draft, next) {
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
                    store.put(next);
                    store.delete(draft.key);
                    changed = true;
                  };
                }
              };
              transaction.oncomplete = () => resolve(changed);
              transaction.onerror = () => reject(transaction.error);
              transaction.onabort = () => reject(transaction.error);
            })
        )
        .catch(() => false);
      return (await fallback.archiveIf(draft, next)) || replaced;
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
