import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OfflineAttachmentInventory } from '../src/components/cms/OfflineAttachmentInventory';
import {
  OfflineDraftEditor,
  OfflineDraftInventory,
} from '../src/components/cms/OfflineDraftEditor';
import { OfflineNewNotes } from '../src/components/cms/OfflineNewNotes';
import { offlineFrame } from '../src/components/cms/offline-document';
import {
  listOfflinePages,
  type OfflinePage,
  removeOfflinePages,
} from '../src/components/cms/offline-store';

function ReadingPage({ page }: { page: OfflinePage }) {
  const [document, setDocument] = useState('');
  const [downloads, setDownloads] = useState<{ name: string; url: string }[]>(
    []
  );
  useEffect(() => {
    const urls = page.assets.map((asset) => ({
      ...asset,
      objectUrl: URL.createObjectURL(
        new Blob([asset.bytes], { type: asset.type })
      ),
    }));
    setDocument(
      offlineFrame(
        page.html,
        new Map(urls.map((asset) => [asset.url, asset.objectUrl]))
      )
    );
    setDownloads(
      urls.map((asset) => ({ name: asset.name, url: asset.objectUrl }))
    );
    return () => {
      for (const asset of urls) URL.revokeObjectURL(asset.objectUrl);
    };
  }, [page]);
  return (
    <section aria-label="離線閱讀">
      <h2>{page.title}</h2>
      <p>
        唯讀副本 · 最後下載 {new Date(page.savedAt).toLocaleString()} · revision{' '}
        {page.revision}
      </p>
      <p>離線時無法確認是否為最新版本。線上恢復後，請回原筆記更新副本。</p>
      {page.omitted > 0 && (
        <p>線上嵌入、互動元件與外部圖片未完整呈現；可展開原始 MDX 閱讀。</p>
      )}
      <iframe
        title="離線筆記內容"
        sandbox="allow-same-origin"
        srcDoc={document}
      />
      <details>
        <summary>原始 MDX（唯讀）</summary>
        <pre>{page.markdown}</pre>
      </details>
      {downloads.length > 0 && (
        <details>
          <summary>已下載附件（{downloads.length}）</summary>
          <ul>
            {downloads.map((asset) => (
              <li key={asset.url}>
                <a download={asset.name} href={asset.url}>
                  {asset.name}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
function OfflineReader() {
  const [pages, setPages] = useState<OfflinePage[]>([]);
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('正在讀取離線副本…');
  const [checked, setChecked] = useState(false);
  const load = useCallback(async () => {
    try {
      const copies = (await listOfflinePages()).filter(
        (page) => page.format === 1
      );
      setPages(copies);
      setChecked(true);
      const path = new URLSearchParams(location.search).get('path');
      setSelected((current) =>
        copies.some((page) => page.id === current)
          ? current
          : (copies.find((page) => page.path === path)?.id ?? '')
      );
      setMessage(
        copies.length
          ? ''
          : '此裝置沒有離線副本，或副本已被瀏覽器清除。請連線後重新下載指定頁面。'
      );
    } catch {
      setMessage(
        '無法讀取離線副本，瀏覽器可能禁止儲存。伺服器筆記與本機草稿未變更。'
      );
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const page = pages.find((page) => page.id === selected);
  const reconnect = useReconnect();
  const busy = editing || writing;
  // Back online: return to the app at once unless the user is mid-task here.
  useEffect(() => {
    if (reconnect === 'online' && !busy && !selected) location.reload();
  }, [reconnect, busy, selected]);
  const path = new URLSearchParams(location.search).get('path');
  const unavailable =
    checked && path && !pages.some((page) => page.path === path);
  const remove = async (ids?: string[]) => {
    try {
      await removeOfflinePages(ids);
      setSelected('');
      await load();
    } catch {
      setMessage('無法清除副本，請重試。');
    }
  };
  const shown = pages.filter((page) =>
    `${page.title}\n${page.markdown}`
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase())
  );
  return (
    <>
      <h1>離線筆記</h1>
      {reconnect !== 'idle' && (
        <p className="offline-connection" role="status">
          {reconnect === 'online'
            ? '已恢復連線。'
            : '正在連線到筆記伺服器…（行動網路下 ZeroTier 可能需要幾秒喚醒）連上後會自動回到工作區。'}
        </p>
      )}
      <nav>
        {!editing && (
          <a className="offline-primary" href="/notes">
            {reconnect === 'offline' ? '立即重試' : '回到工作區'}
          </a>
        )}
        <button type="button" disabled={editing} onClick={() => void load()}>
          重新讀取副本
        </button>
      </nav>
      <OfflineDraftInventory locked={editing} />
      <OfflineAttachmentInventory locked={editing} />
      {!page && <OfflineNewNotes onOpenChange={setWriting} />}
      {writing ? null : page ? (
        <button
          type="button"
          disabled={editing}
          onClick={() => setSelected('')}
        >
          ‹ 所有離線筆記
        </button>
      ) : (
        <>
          {unavailable && (
            <p role="status">
              這個頁面未下載，離線時無法開啟。可閱讀下方已下載的頁面。
            </p>
          )}
          <p className="offline-meta">
            離線編輯會保存為此裝置的待同步草稿，連線後自動儲存。
            {pages.length} 頁 ·{' '}
            {(
              pages.reduce((sum, page) => sum + page.bytes, 0) /
              1024 /
              1024
            ).toFixed(2)}{' '}
            MiB · 瀏覽器可能清除裝置資料，副本不是備份。
          </p>
          <label>
            搜尋已下載頁面{' '}
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {message && <p role="status">{message}</p>}
          <ul aria-label="已下載頁面">
            {shown.map((page) => (
              <li key={page.id}>
                <button
                  type="button"
                  disabled={editing}
                  onClick={() => setSelected(page.id)}
                >
                  {page.title}
                </button>{' '}
                <button
                  type="button"
                  disabled={editing}
                  aria-label={`移除離線副本：${page.title}`}
                  onClick={() => void remove([page.id])}
                >
                  移除副本
                </button>
              </li>
            ))}
          </ul>
          {query && !shown.length && (
            <p>已下載頁面沒有符合的結果；未下載的頁面不在搜尋範圍內。</p>
          )}
          {pages.length > 0 && (
            <details>
              <summary>清除全部離線副本</summary>
              <p>只移除此瀏覽器的閱讀副本，不刪除伺服器筆記或本機草稿。</p>
              <button
                type="button"
                disabled={editing}
                onClick={() => void remove()}
              >
                確認清除全部離線副本
              </button>
            </details>
          )}
        </>
      )}
      {page && (
        <>
          <OfflineDraftEditor
            key={`edit:${page.id}`}
            page={page}
            onEditingChange={setEditing}
          />
          <ReadingPage key={page.id + page.savedAt} page={page} />
        </>
      )}
    </>
  );
}
/** Polls the server while this fallback is shown (iOS wakes ZeroTier slowly). */
function useReconnect() {
  // The reader opened on purpose (not as the /app fallback) does not poll.
  const [state, setState] = useState<'offline' | 'online' | 'idle'>(() =>
    location.pathname === '/notes-offline.html' ? 'idle' : 'offline'
  );
  useEffect(() => {
    if (location.pathname === '/notes-offline.html') return;
    let stopped = false;
    let timer = 0;
    const probe = async () => {
      window.clearTimeout(timer);
      if (stopped || document.hidden) return;
      try {
        const response = await fetch('/api/workspace/pages', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        // 401: reachable, it only wants a sign-in, which the app page shows.
        if ((response.ok || response.status === 401) && !stopped)
          return setState('online');
      } catch {
        /* Still unreachable; try again. */
      }
      if (!stopped) timer = window.setTimeout(probe, 4000);
    };
    void probe();
    const wake = () => void probe();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  return state;
}

const root = document.getElementById('offline-root');
if (root) createRoot(root).render(<OfflineReader />);
