import { isServingOffline } from './offline-api';

/**
 * Every screen offline: the last answer of the app's reads is kept on this
 * device (IndexedDB `offline-reads`) and answers when the server cannot be
 * reached. Pages and diary days come from the offline mirror instead
 * (offline-api.ts); this covers the rest (帳本, search, backlinks,
 * databases, the page index, tasks, link cards).
 */
let database: Promise<IDBDatabase | undefined> | undefined;
const open = () =>
  (database ??= new Promise((resolve) => {
    if (!globalThis.indexedDB) return resolve(undefined);
    const request = indexedDB.open('offline-reads', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('reads');
    request.onsuccess = () => resolve(request.result);
    // shortcut: no database (private mode, blocked) only loses offline copies.
    request.onerror = () => resolve(undefined);
    request.onblocked = () => resolve(undefined);
  }));
const store = async (mode: IDBTransactionMode) =>
  (await open())?.transaction('reads', mode).objectStore('reads');

export async function keepRead(key: string, data: unknown) {
  try {
    (await store('readwrite'))?.put(data, key);
  } catch {
    // A full storage only loses the offline copy.
  }
}

export async function lastRead<T>(key: string): Promise<T | undefined> {
  const reads = await store('readonly').catch(() => undefined);
  if (!reads) return undefined;
  return new Promise((resolve) => {
    const get = reads.get(key);
    get.onsuccess = () => resolve(get.result as T | undefined);
    get.onerror = () => resolve(undefined);
  });
}

/** True for a failure to reach the server at all, not an answer from it. */
export const unreachable = (reason: unknown) =>
  reason instanceof TypeError ||
  (reason instanceof DOMException && reason.name === 'TimeoutError');

const COPIED =
  /^\/api\/workspace\/(?:search|backlinks|mentions|database|index\/page|index\/tasks)(?:\?|$)/;

/** The copy's key for a read this module keeps, or undefined for any other request. */
export function readCopyKey(input: RequestInfo | URL, init?: RequestInit) {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const parsed = new URL(url, location.origin);
  if (parsed.origin !== location.origin) return undefined;
  const method = (
    init?.method ?? (input instanceof Request ? input.method : 'GET')
  ).toUpperCase();
  if (method === 'GET' && COPIED.test(parsed.pathname + parsed.search))
    return `notes:${parsed.pathname}${parsed.search}`;
  // A link card's preview is a POST of the link; the same link, the same card.
  if (
    method === 'POST' &&
    parsed.pathname === '/api/workspace/bookmark' &&
    typeof init?.body === 'string'
  )
    return `notes:bookmark:${init.body}`;
  return undefined;
}

const copyResponse = (text: string) =>
  new Response(text, {
    headers: { 'Content-Type': 'application/json', 'X-Offline-Copy': '1' },
  });

/** Wraps `fetch` once at start-up so every caller of these reads gets copies. */
export function installReadCopies() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const key = readCopyKey(input, init);
    if (!key) return original(input, init);
    // Already known unreachable: answer now instead of waiting on the network.
    if (isServingOffline()) {
      const text = await lastRead<string>(key);
      if (text !== undefined) return copyResponse(text);
    }
    try {
      const response = await original(input, init);
      if (response.ok)
        void response
          .clone()
          .text()
          .then((text) => keepRead(key, text))
          .catch(() => {});
      return response;
    } catch (reason) {
      if (!unreachable(reason)) throw reason;
      const text = await lastRead<string>(key);
      if (text === undefined) throw reason;
      return copyResponse(text);
    }
  };
}
