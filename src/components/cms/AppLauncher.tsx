import '../../styles/notes-pwa.css';

/** /app: every app on one page, like a phone's home screen. */
const APPS = [
  { href: '/notes', name: '筆記', icon: '/icon-192.png' },
  { href: '/finance', name: '帳本', icon: '/finance-icon-192.png' },
  { href: '/diary', name: '日記', icon: '/diary-icon-192.png' },
  { href: '/companion', name: '陪伴', icon: '/companion-icon-192.png' },
];

export function AppLauncher() {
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
    </main>
  );
}
