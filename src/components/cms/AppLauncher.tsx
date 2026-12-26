import { useEffect, useState } from 'react';
import { applyNotesUpdate, registerNotesPwa } from './notes-pwa';
import '../../styles/notes-pwa.css';

/** /app: every app on one page, like a phone's home screen. */
const APPS = [
  { href: '/notes', name: '筆記', icon: '/icon-192.png' },
  { href: '/finance', name: '帳本', icon: '/finance-icon-192.png' },
  { href: '/diary', name: '日記', icon: '/diary-icon-192.png' },
];

export function AppLauncher() {
  // Without this, Safari on /app keeps an old offline copy (and its icons) forever.
  const [update, setUpdate] = useState(false);
  useEffect(
    () => registerNotesPwa((notice) => setUpdate(notice === 'update')),
    []
  );
  return (
    <main className="app-launcher">
      <h1>App</h1>
      <ul>
        {APPS.map((app) => (
          <li key={app.href}>
            <a href={app.href}>
              <img src={app.icon} alt="" width={72} height={72} />
              <span>{app.name}</span>
            </a>
          </li>
        ))}
      </ul>
      {update && (
        <aside className="notes-pwa-status" aria-label="更新" role="status">
          <p>
            新版介面已準備好。{' '}
            <button type="button" onClick={() => void applyNotesUpdate()}>
              立即更新
            </button>
          </p>
        </aside>
      )}
    </main>
  );
}
