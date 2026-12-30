/**
 * FIN-OFF01: 帳本 offline. Entries made without a connection wait in a
 * per-workspace outbox (localStorage) and are sent in order once the server
 * answers again; the last overview is kept so the app still opens. Resends
 * are safe: a transaction or 待確認 item with the same id is the same one.
 */

/** Routes whose writes may wait for the connection. */
export const QUEUEABLE = new Set([
  '/transactions',
  '/inbox',
  // FIN-OFF03: edits, deletes and the cleared mark wait too.
  '/transactions/update',
  '/transaction-state',
  '/transactions/status',
  // FIN-OFF07: confirming a 待確認 card: its receipt and the finished item.
  '/inbox/attach',
  '/inbox/remove',
]);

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

/**
 * Several offline changes to one transaction become one waiting change: an
 * edit and a delete carry the revision the server checks, so a second one
 * sent as is would conflict with the first.
 */
function fold(list: Queued[], route: string, payload: Record<string, unknown>) {
  const id = payload.id;
  if (
    !id ||
    (route !== '/transactions/update' && route !== '/transaction-state')
  )
    return undefined;
  const index = list.findIndex(
    (item) =>
      !item.error &&
      item.payload.id === id &&
      ['/transactions', '/transactions/update'].includes(item.route)
  );
  if (index < 0) return undefined;
  const waiting = list[index];
  const next = [...list];
  const { revision: _revision, ...change } = payload;
  if (waiting.route === '/transactions') {
    // Not on the server yet: change or drop the entry before it goes.
    if (route === '/transaction-state' && payload.deleted === true)
      next.splice(index, 1);
    else if (route === '/transactions/update')
      next[index] = { ...waiting, payload: { ...waiting.payload, ...change } };
    else return undefined;
    return next;
  }
  // A waiting edit: merge into it, or replace it with the delete, keeping
  // the revision the server last gave.
  next[index] = {
    route,
    at: waiting.at,
    payload:
      route === '/transactions/update'
        ? { ...waiting.payload, ...change }
        : { ...payload, revision: waiting.payload.revision },
  };
  return next;
}

/** Throws when the browser cannot keep it (storage full), so nothing is lost silently. */
export function enqueue(
  workspace: string,
  route: string,
  payload: Record<string, unknown>
) {
  const list = outbox(workspace);
  store(
    workspace,
    fold(list, route, payload) ?? [
      ...list,
      { route, payload, at: new Date().toISOString() },
    ]
  );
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

// FIN-OFF02: each screen's last answer is kept on the device (read-copies.ts).
export { keepRead, lastRead } from '../read-copies';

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
      // By content: a change folded in meanwhile may have moved or changed it.
      // shortcut: an entry changed while it was being sent stays and goes again;
      // the server's revision check then flags it. Rare for one person.
      const now = outbox(workspace);
      const sentAt = now.findIndex(
        (other) =>
          !other.error &&
          other.at === item.at &&
          other.route === item.route &&
          JSON.stringify(other.payload) === JSON.stringify(item.payload)
      );
      if (sentAt >= 0) now.splice(sentAt, 1);
      store(workspace, now);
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

/** True when a finance call was queued in the outbox instead of sent. */
export const wasQueued = (result: unknown) =>
  Boolean((result as { queued?: boolean } | undefined)?.queued);

/** A success message that says when the change only waits on this device. */
export const savedText = (text: string, queued: boolean) =>
  queued ? `${text}（離線，連線後送出）` : text;

/** 待確認 items whose removal waits in the outbox: not offered again. */
export const removing = (workspace: string) =>
  new Set(
    outbox(workspace)
      .filter((item) => item.route === '/inbox/remove')
      .map((item) => String(item.payload.id))
  );
