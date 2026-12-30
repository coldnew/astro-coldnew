/**
 * FIN-OFF01: 帳本 offline. Entries made without a connection wait in a
 * per-workspace outbox (localStorage) and are sent in order once the server
 * answers again; the last overview is kept so the app still opens. Resends
 * are safe: a transaction or 待確認 item with the same id is the same one.
 */

/** Routes whose writes may wait for the connection. */
export const QUEUEABLE = new Set(['/transactions', '/inbox']);

export type Queued = {
  route: string;
  payload: Record<string, unknown>;
  at: string;
  /** The server refused it (not a connection problem): kept, not resent. */
  error?: string;
};

const outboxKey = (workspace: string) => `finance-outbox:${workspace}`;
const overviewKey = (workspace: string) => `finance-overview:${workspace}`;

const read = <T>(key: string, fallback: T): T => {
  try {
    const text = localStorage.getItem(key);
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

export const outbox = (workspace: string) =>
  read<Queued[]>(outboxKey(workspace), []);

const store = (workspace: string, list: Queued[]) => {
  if (list.length)
    localStorage.setItem(outboxKey(workspace), JSON.stringify(list));
  else localStorage.removeItem(outboxKey(workspace));
  globalThis.dispatchEvent?.(new Event('finance-outbox'));
};

/** Throws when the browser cannot keep it (storage full), so nothing is lost silently. */
export function enqueue(
  workspace: string,
  route: string,
  payload: Record<string, unknown>
) {
  store(workspace, [
    ...outbox(workspace),
    { route, payload, at: new Date().toISOString() },
  ]);
}

export function discard(workspace: string, index: number) {
  store(
    workspace,
    outbox(workspace).filter((_, position) => position !== index)
  );
}

export const cacheOverview = (workspace: string, data: unknown) => {
  try {
    localStorage.setItem(overviewKey(workspace), JSON.stringify(data));
  } catch {
    // shortcut: a full storage only loses the offline copy, not data.
  }
};

export const cachedOverview = <T>(workspace: string) =>
  read<T | undefined>(overviewKey(workspace), undefined);

/** True for a failure to reach the server at all, not an answer from it. */
export const unreachable = (reason: unknown) =>
  reason instanceof TypeError ||
  (reason instanceof DOMException &&
    (reason.name === 'TimeoutError' || reason.name === 'AbortError'));

/**
 * Sends waiting entries in order; stops at the first connection failure.
 * `send` posts one entry and throws as `financeRequest` does.
 */
export async function flush(
  workspace: string,
  send: (route: string, payload: Record<string, unknown>) => Promise<unknown>
) {
  let sent = 0;
  for (;;) {
    const list = outbox(workspace);
    const index = list.findIndex((item) => !item.error);
    if (index < 0) break;
    const item = list[index];
    try {
      await send(item.route, item.payload);
      store(
        workspace,
        outbox(workspace).filter((_, position) => position !== index)
      );
      sent += 1;
    } catch (reason) {
      if (unreachable(reason)) break;
      const now = outbox(workspace);
      now[index] = {
        ...item,
        error: reason instanceof Error ? reason.message : String(reason),
      };
      store(workspace, now);
    }
  }
  return sent;
}

/**
 * FIN-OFF02: the last answer of every read (accounts, transactions, reports,
 * the bill calendar…) is kept on the device, so each screen opens offline
 * with what it showed last. IndexedDB, not localStorage: lists can be large.
 */
const READS = 'finance-reads';
let readsDb: Promise<IDBDatabase | undefined> | undefined;
const openReads = () =>
  (readsDb ??= new Promise((resolve) => {
    if (!globalThis.indexedDB) return resolve(undefined);
    const request = indexedDB.open(READS, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('reads');
    request.onsuccess = () => resolve(request.result);
    // shortcut: no database (private mode, blocked) only loses offline copies.
    request.onerror = () => resolve(undefined);
    request.onblocked = () => resolve(undefined);
  }));
const readsStore = async (mode: IDBTransactionMode) =>
  (await openReads())?.transaction('reads', mode).objectStore('reads');

export async function keepRead(key: string, data: unknown) {
  try {
    (await readsStore('readwrite'))?.put(data, key);
  } catch {
    // A full storage only loses the offline copy.
  }
}

export async function lastRead<T>(key: string): Promise<T | undefined> {
  const store = await readsStore('readonly').catch(() => undefined);
  if (!store) return undefined;
  return new Promise((resolve) => {
    const get = store.get(key);
    get.onsuccess = () => resolve(get.result as T | undefined);
    get.onerror = () => resolve(undefined);
  });
}
