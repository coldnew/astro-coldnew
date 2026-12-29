import { prepareOfflineDocument } from './offline-document';
import { nativeApp } from './offline-photos';
import {
  type OfflineAsset,
  type OfflinePage,
  reserveOfflinePage,
  saveOfflinePage,
} from './offline-store';
import { isNotesRegistration } from './pwa-readiness';

const maxBytes = 64 * 1024 * 1024;
const maxAssetBytes = 20 * 1024 * 1024;
async function boundedBody(response: Response, limit: number) {
  if (!response.ok || response.redirected)
    throw new Error(`下載失敗（${response.status}），既有副本仍保留。`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error('無法讀取下載內容。');
  let size = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('離線副本超過下載上限（單檔 20 MiB／每頁 64 MiB）。');
    }
    chunks.push(value);
  }
  return new Blob(chunks, {
    type: response.headers.get('content-type') ?? 'application/octet-stream',
  });
}
/** The service worker that reopens pages offline is installed and current. */
async function offlineReader(signal: AbortSignal) {
  if (!('serviceWorker' in navigator))
    throw new Error('目前網址無法離線重開；請先設定受信任的 HTTPS。');
  const registration = await navigator.serviceWorker.getRegistration('/app');
  if (
    !isNotesRegistration(registration, location.origin) ||
    registration?.active?.state !== 'activated'
  )
    throw new Error('離線啟動尚未準備好，請保持連線並稍後重試。');
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = (error?: Error) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancelled);
      channel.port1.close();
      channel.port2.close();
      if (error) reject(error);
      else resolve();
    };
    const cancelled = () =>
      finish(new DOMException('下載已取消。', 'AbortError'));
    const timer = window.setTimeout(
      () =>
        finish(
          new Error(
            '離線閱讀介面尚未啟用。請先完成儲存，關閉所有工作區視窗後重新開啟，再下載。'
          )
        ),
      2000
    );
    channel.port1.onmessage = (event) => {
      if (event.data?.offlineReading === 1) finish();
    };
    signal.addEventListener('abort', cancelled, { once: true });
    if (signal.aborted) cancelled();
    else {
      try {
        registration.active?.postMessage('notes-offline-reader-capability', [
          channel.port2,
        ]);
      } catch {
        finish(new Error('離線介面正在換版，請稍後重試。'));
      }
    }
  });
}

export async function downloadOfflinePage(
  id: string,
  signal: AbortSignal,
  progress: (message: string) => void,
  { assets: withAssets = true }: { assets?: boolean } = {}
) {
  if (!window.isSecureContext)
    throw new Error('目前網址無法離線重開；請先設定受信任的 HTTPS。');
  // The iPhone app opens its own copy of the UI, with no service worker.
  if (!nativeApp()) await offlineReader(signal);
  const token = await reserveOfflinePage(id);
  const json = async (url: string) => {
    const response = await fetch(url, {
      signal,
      cache: 'no-store',
      redirect: 'error',
    });
    return JSON.parse(
      await (await boundedBody(response, maxAssetBytes)).text()
    );
  };
  progress('正在下載已儲存的筆記…');
  const result = await json(
    `/api/workspace/offline-page?id=${encodeURIComponent(id)}`
  );
  const post = result.post;
  if (
    post?.id !== id ||
    typeof post.markdown !== 'string' ||
    typeof post.revision !== 'string'
  )
    throw new Error('筆記回應不完整，未建立離線副本。');
  const prepared = prepareOfflineDocument(
    typeof result.html === 'string' ? result.html : null,
    post.markdown,
    location.origin
  );
  if (prepared.urls.length > 128)
    throw new Error('本頁附件超過 128 個，未建立離線副本。');
  let bytes = new Blob([JSON.stringify(post), prepared.html]).size;
  const assets: OfflineAsset[] = [];
  for (const [index, url] of (withAssets ? prepared.urls : []).entries()) {
    signal.throwIfAborted();
    progress(`正在下載附件 ${index + 1}／${prepared.urls.length}…`);
    const response = await fetch(url, {
      signal,
      cache: 'no-store',
      redirect: 'error',
    });
    const blob = await boundedBody(
      response,
      Math.min(maxAssetBytes, maxBytes - bytes)
    );
    bytes += blob.size;
    const name =
      new URL(url, location.origin).searchParams
        .get('path')
        ?.split('/')
        .at(-1) || '附件';
    assets.push({
      url,
      bytes: await blob.arrayBuffer(),
      type: blob.type,
      name,
    });
  }
  if (bytes > maxBytes) throw new Error('本頁離線副本超過 64 MiB。');
  // The revision is checked again after all attachment downloads. Never label a
  // stale or partial download as current, and never write to the note API.
  const current = (
    await json(`/api/workspace/page?id=${encodeURIComponent(id)}`)
  ).post;
  if (current?.id !== id || current.revision !== post.revision)
    throw new Error('下載期間筆記已更新，請重新下載；既有副本仍保留。');
  signal.throwIfAborted();
  const page: OfflinePage = {
    format: 1,
    id,
    workspaceId: post.workspaceId,
    path: post.path,
    revision: post.revision,
    title: String(post.frontmatter?.title || '未命名筆記'),
    markdown: post.markdown,
    frontmatter: post.frontmatter ?? {},
    html: prepared.html,
    assets,
    bytes,
    omitted: prepared.omitted,
    savedAt: new Date().toISOString(),
  };
  await saveOfflinePage(page, token, signal);
  return page;
}
