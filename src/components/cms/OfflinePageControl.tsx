import { useEffect, useRef, useState } from 'react';
import { downloadOfflinePage } from './offline-download';
import {
  listOfflinePages,
  type OfflinePage,
  removeOfflinePages,
} from './offline-store';

export function OfflinePageControl({
  id,
  revision,
  disabled,
}: {
  id?: string;
  revision?: string;
  disabled: boolean;
}) {
  const [copy, setCopy] = useState<OfflinePage>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    let active = true;
    setCopy(undefined);
    const load = () => {
      if (!id || document.visibilityState === 'hidden') return;
      void listOfflinePages()
        .then((pages) => {
          if (active) setCopy(pages.find((page) => page.id === id));
        })
        .catch(() => {
          if (active) setMessage('無法讀取此裝置的離線副本。');
        });
    };
    load();
    window.addEventListener('focus', load);
    window.addEventListener('pageshow', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      window.removeEventListener('focus', load);
      window.removeEventListener('pageshow', load);
      document.removeEventListener('visibilitychange', load);
      controller.current?.abort();
    };
  }, [id]);
  return (
    <section className="cms-offline-page" aria-label="此裝置離線使用">
      <h3>此裝置離線使用</h3>
      <p>
        只下載這一頁與本機附件，僅此瀏覽器可用；外部嵌入不下載。可另建離線 MDX
        草稿，連線核對後同步；副本不是備份。
      </p>
      {copy && (
        <p>
          {copy.revision === revision
            ? '已下載此儲存版本'
            : '離線副本是舊版本，請更新'}{' '}
          · {new Date(copy.savedAt).toLocaleString()} ·{' '}
          {(copy.bytes / 1024 / 1024).toFixed(2)} MiB
        </p>
      )}
      {!window.isSecureContext && (
        <p>目前網址需要受信任的 HTTPS，才能離線重開。</p>
      )}
      {disabled && <p>請先完成儲存，再下載伺服器上的版本。</p>}
      <div>
        <button
          type="button"
          disabled={!id || disabled || busy || !window.isSecureContext}
          onClick={async () => {
            if (!id) return;
            const abort = new AbortController();
            controller.current = abort;
            setBusy(true);
            try {
              const page = await downloadOfflinePage(
                id,
                abort.signal,
                setMessage
              );
              setCopy(page);
              setMessage('離線副本已完整下載。');
            } catch (error) {
              setMessage(
                abort.signal.aborted
                  ? '下載已取消，既有副本仍保留。'
                  : error instanceof DOMException &&
                      error.name === 'QuotaExceededError'
                    ? '儲存空間不足，未更新離線副本；既有副本仍保留。'
                    : error instanceof Error
                      ? error.message
                      : '下載失敗，既有副本仍保留。'
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {copy ? '更新離線副本' : '供此裝置離線使用'}
        </button>
        {busy && (
          <button type="button" onClick={() => controller.current?.abort()}>
            取消下載
          </button>
        )}
        {copy && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              try {
                await removeOfflinePages([copy.id]);
                setCopy(undefined);
                setMessage('已移除此裝置的離線副本，伺服器筆記與草稿未變更。');
              } catch {
                setMessage('無法移除離線副本，請重試。');
              }
            }}
          >
            取消離線使用
          </button>
        )}
        <a href="/notes-offline.html">閱讀與管理離線筆記</a>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
