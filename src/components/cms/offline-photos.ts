// Shared with notes/service-worker.js, which shows queued photos from here.
const DATABASE = 'notes-offline-photos';
const STORE = 'photos';
const MAX_BYTES = 20 * 1024 * 1024; // the server's limit for these uploads
const TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

export type QueuedPhoto = {
  /** The image reference in the note, e.g. /blog/_offline/<page>/<sha256>.jpg */
  url: string;
  page: string;
  workspaceId: string;
  digest: string;
  extension: string;
  type: string;
  bytes: ArrayBuffer;
};

const hex = async (data: BufferSource) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('');

/** The page's attachment folder; same rule as the server's upload/offline route. */
export async function offlineFolder(page: string) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(page)
    ? page
    : `p${(await hex(new TextEncoder().encode(page))).slice(0, 40)}`;
}

/**
 * The address a photo will have on the server, known before uploading: the
 * server names these files by page and content, so the note's text never
 * needs rewriting after the upload.
 */
export function photoAddress(
  folder: string,
  digest: string,
  name: string,
  type: string
) {
  const extension =
    /\.(jpe?g|png|gif|webp)$/i.exec(name)?.[0].toLowerCase() ?? TYPES[type];
  if (!extension) return undefined;
  return { url: `/blog/_offline/${folder}/${digest}${extension}`, extension };
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, { keyPath: 'url' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = operation(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/** Keeps a photo added while the server is unreachable on this device. */
export async function queuePhoto(
  file: File,
  page: string,
  workspaceId: string
): Promise<{ fileName: string; url: string; path: string }> {
  if (!crypto.subtle) throw new Error('離線加入照片需要使用 HTTPS 網址');
  // An empty file can never upload; it would stay 待同步 for good.
  if (!file.size) throw new Error(`「${file.name}」是空的檔案`);
  if (file.size > MAX_BYTES)
    throw new Error(`「${file.name}」超過離線照片 20 MB 上限`);
  const bytes = await file.arrayBuffer();
  const digest = await hex(bytes);
  const address = photoAddress(
    await offlineFolder(page),
    digest,
    file.name,
    file.type
  );
  if (!address)
    throw new Error(
      `離線時無法加入「${file.name}」：只支援 JPEG、PNG、GIF、WebP`
    );
  const photo: QueuedPhoto = {
    ...address,
    page,
    workspaceId,
    digest,
    type: file.type || 'image/jpeg',
    bytes,
  };
  await run('readwrite', (store) => store.put(photo));
  // The app has no service worker: it shows a queued photo only once it holds the bytes.
  await nativeApp()
    ?.postMessage({
      type: 'upload',
      key: photo.url,
      path: uploadPath(photo),
      data: base64(photo.bytes),
    })
    .catch(() => {});
  return { fileName: file.name, url: address.url, path: address.url.slice(6) };
}

/** How many photos wait on this device for upload. */
export async function queuedPhotoCount() {
  return (await run('readonly', (store) => store.count())) as number;
}

let running: Promise<number> | undefined;
let again = false;

/**
 * Uploads queued photos; each one leaves the queue once the server confirms
 * it. One round at a time: a call during a round makes it go once more.
 */
export function uploadQueuedPhotos(): Promise<number> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let sent = 0;
    do {
      again = false;
      sent += await uploadRound();
    } while (again);
    return sent;
  })().finally(() => {
    running = undefined;
  });
  return running;
}

const uploadPath = (photo: QueuedPhoto) =>
  `/api/workspace/upload/offline?${new URLSearchParams({
    id: photo.page,
    workspaceId: photo.workspaceId,
    name: `${photo.digest}${photo.extension}`,
    digest: photo.digest,
  })}`;

type NativeApp = { postMessage: (message: unknown) => Promise<unknown> };
/** The iPhone app (ios/), which keeps the UI itself; undefined in a browser. */
export const nativeApp = () =>
  (globalThis as { webkit?: { messageHandlers?: { native?: NativeApp } } })
    .webkit?.messageHandlers?.native;

/** A tap of the iPhone's haptic engine in the app; nothing in a browser. */
export const haptic = (
  kind: 'selection' | 'light' | 'success' | 'warning' | 'error' = 'selection'
) =>
  void nativeApp()
    ?.postMessage({ type: 'haptic', kind })
    .catch(() => {});

const base64 = (bytes: ArrayBuffer) => {
  const view = new Uint8Array(bytes);
  let text = '';
  for (let i = 0; i < view.length; i += 0x8000)
    text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(text);
};

/**
 * In the app: photos the app reports as uploaded leave the queue, the rest
 * are handed to it (it ignores a photo already on its way).
 */
export async function handOff(
  native: NativeApp,
  photos: QueuedPhoto[],
  remove: (url: string) => Promise<unknown>
) {
  const done = new Set(
    ((await native.postMessage({ type: 'uploaded' }).catch(() => [])) ??
      []) as string[]
  );
  let sent = 0;
  for (const photo of photos) {
    if (done.has(photo.url)) {
      await remove(photo.url);
      sent++;
      continue;
    }
    await native
      .postMessage({
        type: 'upload',
        key: photo.url,
        path: uploadPath(photo),
        data: base64(photo.bytes),
      })
      .catch(() => {});
  }
  return sent;
}

async function uploadRound() {
  const queued = (await run('readonly', (store) =>
    store.getAll()
  )) as QueuedPhoto[];
  // Queued before empty files were refused: they can never upload.
  for (const photo of queued)
    if (!photo.bytes.byteLength)
      await run('readwrite', (store) => store.delete(photo.url));
  const photos = queued.filter((photo) => photo.bytes.byteLength);
  const native = nativeApp();
  if (native)
    return handOff(native, photos, (url) =>
      run('readwrite', (store) => store.delete(url))
    );
  let sent = 0;
  for (const photo of photos) {
    const response = await fetch(uploadPath(photo), {
      method: 'POST',
      body: photo.bytes,
      cache: 'no-store',
    }).catch(() => undefined);
    // Unreachable again: the rest waits for the next round.
    if (!response) break;
    // shortcut: a photo the server refuses (note deleted, locked or not yet created) stays queued and keeps showing on this device; retried every round.
    if (!response.ok) continue;
    const data = await response.json().catch(() => ({}));
    if (data.file?.url !== photo.url) continue;
    await run('readwrite', (store) => store.delete(photo.url));
    sent++;
  }
  return sent;
}
