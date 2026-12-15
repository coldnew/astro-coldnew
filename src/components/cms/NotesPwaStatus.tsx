import { useEffect, useState } from 'react';
import { applyNotesUpdate, registerNotesPwa } from './notes-pwa';
import { startOfflineMirror } from './offline-mirror';
import { subscribeWorkspaceEvents } from './workspace-events';
import '../../styles/notes-pwa.css';

export function NotesPwaStatus() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [notice, setNotice] = useState<'update' | 'unavailable'>();
  const [dismissed, setDismissed] = useState('');
  useEffect(() => {
    const stop = import.meta.env.DEV ? () => {} : registerNotesPwa(setNotice);
    const stopMirror = import.meta.env.DEV ? () => {} : startOfflineMirror();
    const disconnected = () => setOffline(true);
    const connected = () => setOffline(false);
    const error = subscribeWorkspaceEvents('error', disconnected);
    const hello = subscribeWorkspaceEvents('hello', connected);
    window.addEventListener('offline', disconnected);
    return () => {
      stop();
      stopMirror();
      error();
      hello();
      window.removeEventListener('offline', disconnected);
    };
  }, []);
  const key = `${offline ? 'offline' : ''}:${notice ?? ''}`;
  if ((!offline && !notice) || dismissed === key) return null;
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
      {offline && (
        <p>
          無法連線到筆記伺服器。請保留此視窗並確認本機草稿狀態，連線恢復後會核對儲存。
        </p>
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
