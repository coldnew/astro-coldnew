import { nativeApp } from './offline-photos';
import { fetchJson, signIn } from './request-utils';
import { HttpError } from './source-read-failure';

/** WKWebView drops File/Blob POST bodies on app://; ArrayBuffer arrives. */
const CHUNK = 2 * 1024 * 1024;

const chunkUrl = (url: string, upload: string, offset: number, size: number) =>
  `${url}${url.includes('?') ? '&' : '?'}upload=${upload}&offset=${offset}&size=${size}`;

const statusUrl = (url: string, upload: string) =>
  `${url}${url.includes('?') ? '&' : '?'}upload=${upload}`;

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

type NativeStatus = {
  copied?: number;
  state?: string;
  error?: string;
  result?: unknown;
};

/**
 * Copy a large file into the App, then wait while the native background
 * session sends it. Undefined when this IPA has no file handoff.
 */
async function nativeUpload(
  url: string,
  file: Blob
): Promise<Response | undefined> {
  const native = nativeApp();
  if (!native || !url.startsWith('/api/')) return;
  const upload = crypto.randomUUID();
  let started: unknown;
  try {
    started = await native.postMessage({
      type: 'fileBegin',
      id: upload,
      path: url,
      size: file.size,
    });
  } catch {
    return;
  }
  if (!started || typeof started !== 'object') return;
  let copied = (started as NativeStatus).copied ?? 0;
  for (let offset = copied; offset < file.size; offset += CHUNK) {
    const put = await fetch(
      `/native/file-chunk?id=${upload}&offset=${offset}`,
      {
        method: 'POST',
        body: await file.slice(offset, offset + CHUNK).arrayBuffer(),
      }
    );
    if (!put.ok) throw new Error('無法把檔案交給 App');
    copied = offset + Math.min(CHUNK, file.size - offset);
  }
  await native.postMessage({ type: 'fileSend', id: upload });
  for (;;) {
    const status = (await native.postMessage({
      type: 'fileStatus',
      id: upload,
    })) as NativeStatus;
    if (status?.state === 'done' && status.result)
      return Response.json(status.result);
    if (status?.state === 'failed') throw new Error(status.error || '上傳失敗');
    await pause(400);
  }
}

/** Sequential 2 MiB chunks; a failed chunk asks the server how far it got. */
async function chunkUpload(url: string, file: Blob): Promise<Response> {
  const upload = crypto.randomUUID();
  let response: Response | undefined;
  for (let offset = 0; offset < file.size; ) {
    response = await fetch(chunkUrl(url, upload, offset, file.size), {
      method: 'POST',
      body: await file.slice(offset, offset + CHUNK).arrayBuffer(),
    });
    if (!response.ok) {
      const status = await fetch(statusUrl(url, upload));
      if (!status.ok) return response;
      const payload = (await status.json()) as {
        file?: unknown;
        received?: number;
      };
      if (payload.file) return Response.json(payload);
      if (typeof payload.received !== 'number') return response;
      offset = payload.received;
      continue;
    }
    const payload = (await response.clone().json()) as {
      file?: unknown;
      received?: number;
    };
    if (payload.file) return response;
    offset =
      typeof payload.received === 'number' ? payload.received : offset + CHUNK;
  }
  return response as Response;
}

/**
 * POST a file. Browsers stream the File. The iPhone app sends ArrayBuffer,
 * and files over 2 MiB go in chunks so a large video is never held whole.
 * A new IPA copies those chunks to disk and keeps sending in the background.
 * shortcut: the phone does not transcode; the server already runs ffmpeg.
 */
export async function postFile(
  url: string,
  file: Blob,
  chunk = false
): Promise<Response> {
  if (!file.size) throw new Error('檔案是空的');
  if (!nativeApp()) return fetch(url, { method: 'POST', body: file });
  if (!chunk || file.size <= CHUNK)
    return fetch(url, { method: 'POST', body: await file.arrayBuffer() });
  return (await nativeUpload(url, file)) ?? chunkUpload(url, file);
}

/** Same as postFile, then the JSON body fetchJson would return. */
export async function postFileJson<T>(
  url: string,
  file: Blob,
  chunk = false
): Promise<T> {
  if (!nativeApp() && file.size)
    return fetchJson<T>(url, { method: 'POST', body: file });
  const response = await postFile(url, file, chunk);
  const payload = await response.json();
  if (response.status === 401 && payload.code === 'AUTH') signIn();
  if (!response.ok)
    throw new HttpError(
      `${response.status}: ${payload.error ?? 'CMS request failed'}`,
      response.status
    );
  return payload as T;
}
