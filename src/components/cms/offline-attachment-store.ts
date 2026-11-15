import { uniqueId } from './browser-utils';
import { browserDraftStore } from './note-drafts';
import {
  type OfflineAttachmentRef,
  validAttachmentManifest,
} from './offline-attachments';
export type QueuedAttachment = OfflineAttachmentRef & {
  format: 1;
  page: string;
  workspaceId: string;
  bytes: ArrayBuffer;
  createdAt: string;
  owner: string;
};
async function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('notes-offline-attachments', 1);
    let blocked = false;
    request.onupgradeneeded = () =>
      request.result.createObjectStore('files', { keyPath: 'id' });
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('附件佇列正由其他視窗使用，請稍後重試。'));
    };
  });
}
async function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('files', mode);
    let request: IDBRequest<T>;
    try {
      request = operation(tx.objectStore('files'));
    } catch (error) {
      tx.abort();
      db.close();
      reject(error);
      return;
    }
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
export type QueuedAttachmentSummary = Omit<QueuedAttachment, 'bytes'>;
export async function listQueuedAttachments() {
  const db = await open();
  return new Promise<QueuedAttachmentSummary[]>((resolve, reject) => {
    const tx = db.transaction('files');
    const request = tx.objectStore('files').openCursor();
    const items: QueuedAttachmentSummary[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const { bytes: _bytes, ...item } = cursor.value as QueuedAttachment;
      items.push(item);
      cursor.continue();
    };
    tx.oncomplete = () => {
      db.close();
      resolve(items);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}
export const readQueuedAttachment = (id: string) =>
  run<QueuedAttachment | undefined>('readonly', (store) => store.get(id));
/** Cleanup and draft attachment commits share this lock; no expiry-based ownership. */
export async function withAttachmentQueueLock<T>(action: () => Promise<T>) {
  if (navigator.locks)
    return navigator.locks.request('notes-offline-attachment-queue', action);
  // Without cross-tab exclusion we may append immutable files, but never clear them.
  return action();
}
export async function queueAttachment(
  file: File,
  page: string,
  workspaceId: string,
  owner: string
): Promise<QueuedAttachment> {
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw new Error('離線附件須為非空檔案，且每個不超過 20 MiB。');
  const bytes = await file.arrayBuffer();
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('');
  const item: QueuedAttachment = {
    format: 1,
    id: uniqueId(),
    page,
    workspaceId,
    bytes,
    digest,
    name: file.name,
    type: file.type,
    size: bytes.byteLength,
    createdAt: new Date().toISOString(),
    owner,
  };
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    const store = tx.objectStore('files');
    const request = store.openCursor();
    let total = item.size;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        const cursor = request.result;
        if (cursor) {
          const size = cursor.value.size;
          if (!Number.isSafeInteger(size) || size < 0)
            throw new Error('附件佇列格式不相容，未加入或移除檔案。');
          total += size;
          if (total > 256 * 1024 * 1024)
            throw new Error(
              '此裝置附件佇列超過 256 MiB，請先備份並清除不再使用的檔案。'
            );
          cursor.continue();
        } else store.add(item);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(failure ?? tx.error);
    };
    tx.onerror = () => {
      db.close();
      reject(failure ?? tx.error);
    };
  });
  return item;
}
export async function clearUnreferencedAttachments() {
  if (!navigator.locks)
    throw new Error('此瀏覽器無法安全協調跨視窗清除，未移除任何附件。');
  return withAttachmentQueueLock(async () => {
    const drafts = browserDraftStore();
    const records = await drafts.list();
    if (drafts.isPersistent?.() !== true)
      throw new Error('無法核對本機草稿，未清除附件。');
    if (
      records.some(
        (draft) => !validAttachmentManifest(draft.offlineAttachments)
      )
    )
      throw new Error('有不相容的附件紀錄，請先備份，未清除附件。');
    const referenced = new Set(
      records.flatMap(
        (draft) => draft.offlineAttachments?.items.map((item) => item.id) ?? []
      )
    );
    const items = await listQueuedAttachments();
    if (
      items.some((item) => item.format !== 1 || typeof item.owner !== 'string')
    )
      throw new Error('有不相容的附件佇列資料，請先下載備份，未清除任何檔案。');
    let removed = 0;
    for (const item of items)
      if (
        !referenced.has(item.id) &&
        !records.some((draft) => draft.key === item.owner)
      ) {
        await run('readwrite', (store) => store.delete(item.id));
        removed++;
      }
    return removed;
  });
}
export async function uploadQueuedAttachment(
  item: QueuedAttachment,
  signal: AbortSignal
) {
  if (item.format !== 1 || !(item.bytes instanceof ArrayBuffer))
    throw new Error('附件佇列格式不相容，未上傳或移除檔案。');
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', item.bytes)),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('');
  if (digest !== item.digest || item.bytes.byteLength !== item.size)
    throw new Error('本機附件內容不完整，未上傳；請保留檔案並備份。');
  const query = new URLSearchParams({
    id: item.page,
    workspaceId: item.workspaceId,
    name: item.name,
    digest: item.digest,
  });
  const response = await fetch(`/api/workspace/upload/offline?${query}`, {
    method: 'POST',
    body: item.bytes,
    signal,
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || `附件上傳失敗（${response.status}）`);
  const extension = /\.[a-z0-9]+$/i.exec(item.name)?.[0].toLowerCase();
  const expected = `/blog/_offline/${item.page}/${item.digest}${extension ?? ''}`;
  if (
    data.file?.digest !== item.digest ||
    data.file?.page !== item.page ||
    data.file?.size !== item.size ||
    typeof data.file?.url !== 'string' ||
    data.file.url !== expected ||
    !/^\/blog\/_offline\/[a-zA-Z0-9_-]+\/[a-f0-9]{64}\.[a-z0-9]+$/.test(
      data.file.url
    )
  )
    throw new Error('附件確認不符，未標記完成；可重試同一份檔案。');
  return data.file.url as string;
}
