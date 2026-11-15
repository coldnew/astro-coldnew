import { uniqueId } from './browser-utils';

export type OfflineAsset = {
  url: string;
  name: string;
  bytes: ArrayBuffer;
  type: string;
};
export type OfflinePage = {
  format: 1;
  id: string;
  workspaceId: string;
  path: string;
  revision: string;
  title: string;
  markdown: string;
  frontmatter: Record<string, unknown>;
  html: string;
  savedAt: string;
  bytes: number;
  omitted: number;
  assets: OfflineAsset[];
};
const database = 'notes-offline-reading';
async function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('pages', { keyPath: 'id' });
      request.result.createObjectStore('requests');
    };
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
      reject(new Error('離線資料庫正由其他視窗使用，請稍後重試。'));
    };
  });
}
export async function listOfflinePages() {
  const db = await open();
  return new Promise<OfflinePage[]>((resolve, reject) => {
    const tx = db.transaction('pages');
    const request = tx.objectStore('pages').getAll();
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}
export async function reserveOfflinePage(id: string) {
  const token = uniqueId();
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('requests', 'readwrite');
    tx.objectStore('requests').put(token, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
  return token;
}
export async function saveOfflinePage(
  page: OfflinePage,
  token: string,
  signal: AbortSignal
) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['pages', 'requests'], 'readwrite');
    let failure: unknown;
    const request = tx.objectStore('requests').get(page.id);
    request.onsuccess = () => {
      if (signal.aborted || request.result !== token) {
        tx.abort();
        return;
      }
      try {
        tx.objectStore('pages').put(page);
        tx.objectStore('requests').delete(page.id);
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
      reject(
        failure ??
          tx.error ??
          new DOMException('下載已取消或由其他視窗取代。', 'AbortError')
      );
    };
  });
}
/** Invalidate in-flight downloads in the same transaction as removal. Never touch drafts. */
export async function removeOfflinePages(ids?: string[]) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['pages', 'requests'], 'readwrite');
    for (const store of ['pages', 'requests']) {
      const records = tx.objectStore(store);
      if (ids) for (const id of ids) records.delete(id);
      else records.clear();
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}
