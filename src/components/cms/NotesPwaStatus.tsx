import { useEffect, useRef, useState } from 'react';
import { browserDraftStore } from './note-drafts';
import { applyNotesUpdate, registerNotesPwa } from './notes-pwa';
import { isServingOffline, onOfflineChange } from './offline-api';
import { startOfflineMirror } from './offline-mirror';
import { queuedPhotoCount } from './offline-photos';
import { DRAFTS_SYNCED, pendingSyncTitles } from './offline-sync';
import { subscribeWorkspaceEvents } from './workspace-events';
import '../../styles/notes-pwa.css';

export function NotesPwaStatus() {
  const [offline, setOffline] = useState(
    !navigator.onLine || isServingOffline()
  );
  const [notice, setNotice] = useState<'update' | 'unavailable'>();
  const [dismissed, setDismissed] = useState('');
  // 待同步: what this device still holds for the server, the same in every app.
  const [pending, setPending] = useState<string[]>([]);
  const [stale, setStale] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    let live = true;
    const count = async () => {
      const titles = pendingSyncTitles(
        await browserDraftStore()
          .list()
          .catch(() => [])
      );
      const photos = await queuedPhotoCount().catch(() => 0);
      const items = photos ? [...titles, `${photos} 張照片`] : titles;
      if (!live) return;
      // Online, an item counts only if still there a round later (not a save in flight).
      setStale(items.length > 0 && last.current > 0);
      last.current = items.length;
      setPending(items);
    };
    void count();
    const timer = setInterval(count, 15000);
    const now = () => void count();
    window.addEventListener('online', now);
    window.addEventListener('offline', now);
    window.addEventListener(DRAFTS_SYNCED, now);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('online', now);
      window.removeEventListener('offline', now);
      window.removeEventListener(DRAFTS_SYNCED, now);
    };
  }, []);
  useEffect(() => {
    const stop = import.meta.env.DEV ? () => {} : registerNotesPwa(setNotice);
    const stopMirror = import.meta.env.DEV ? () => {} : startOfflineMirror();
    const disconnected = () => setOffline(true);
    const connected = () => setOffline(false);
    const error = subscribeWorkspaceEvents('error', disconnected);
    const hello = subscribeWorkspaceEvents('hello', connected);
    window.addEventListener('offline', disconnected);
    const local = onOfflineChange(setOffline);
    return () => {
      local();
      stop();
      stopMirror();
      error();
      hello();
      window.removeEventListener('offline', disconnected);
    };
  }, []);
  const waiting = pending.length > 0 && (offline || stale);
  const key = `${offline ? 'offline' : ''}:${notice ?? ''}:${waiting ? pending.length : 0}`;
  if ((!offline && !notice && !waiting) || dismissed === key) return null;
  return (
    <aside
      className="notes-pwa-status"
      aria-label="工作區連線與更新"
      role="status"
    >
      <button
        type="button"
        aria-label="關閉連線與更新提示"
        onClick={() => setDismissed(key)}
      >
        ×
      </button>
      {offline && !waiting && <p>離線中 · 修改會在連線後自動同步</p>}
      {waiting && (
        <details className="notes-pwa-pending">
          <summary>
            {offline ? '離線中 · ' : ''}
            {pending.length} 項待同步
            {offline ? '，連線後自動送出' : ''}
          </summary>
          <ul>
            {pending.map((title, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: titles repeat; the list is rebuilt whole.
              <li key={index}>{title}</li>
            ))}
          </ul>
          {!offline && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('online'))}
            >
              立即同步
            </button>
          )}
        </details>
      )}
      {notice === 'update' && (
        <p>
          新版介面已準備好。確認顯示「筆記已儲存」後即可更新；未送出的文字會在重新載入後自動恢復。{' '}
          <button type="button" onClick={() => void applyNotesUpdate()}>
            立即更新
          </button>
        </p>
      )}
      {notice === 'unavailable' && (
        <p>離線啟動尚未準備好，線上編輯仍可使用。</p>
      )}
    </aside>
  );
}
