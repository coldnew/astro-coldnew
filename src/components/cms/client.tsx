import './polyfills';
import '../../styles/finance.css';
import '../../styles/video-embed.css';
import '../../styles/toc-block.css';
import '../../styles/note-colors.css';
import '../../styles/link-buttons.css';
import '../../styles/diagram.css';
import '../../styles/stock-chart.css';
import '../../styles/image-grid.css';
import { createRoot } from 'react-dom/client';
import '../../styles/cms.css';
import '../../styles/cms-touch.css';
import '../../styles/cms-touch-drag.css';
import '../../styles/cms-block-picking.css';
import '../../styles/cms-phone.css';
import '../../styles/cms-blockquote.css';
import '../../styles/cms-link-card.css';
import '../../styles/cms-note-tags.css';
import '../../styles/cms-ai.css';
import '../../styles/cms-sidebar.css';
import '../../styles/reading.css';
import '../../styles/x-post.css';
import { AppLauncher } from './AppLauncher';
import { startAppLock } from './app-lock';
import { syncBillReminders } from './bill-reminders';
import { CmsApp } from './CmsApp';
import { initializeDraftSession } from './draft-session';
import { reportError } from './error-report';
import { startKeyTrace } from './key-trace';
import { NotesPwaStatus } from './NotesPwaStatus';
import { LAUNCHER } from './notes-history';
import { installReadCopies } from './read-copies';

startKeyTrace();
// Every screen offline: reads keep their last answer on this device.
installReadCopies();

const root = document.getElementById('cms-root');
startAppLock();
// iPhone app: refresh the charge reminders at launch and on return.
void syncBillReminders();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void syncBillReminders();
});

window.addEventListener('error', (event) => {
  if (root?.classList.contains('cms-boot')) {
    const msg = event.error?.message || event.message || 'unknown';
    const stack = event.error?.stack
      ? `\n${String(event.error.stack).slice(0, 800)}`
      : '';
    root.textContent = `JS 錯誤：${msg}${stack}`;
    root.style.color = '#c00';
    root.style.fontSize = '14px';
    root.style.whiteSpace = 'pre-wrap';
    root.style.padding = '12px';
  }
  console.error('global error', event.error || event.message);
  reportError(event.error ?? event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  if (root?.classList.contains('cms-boot')) {
    const reason =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason);
    const stack =
      event.reason instanceof Error && event.reason.stack
        ? `\n${String(event.reason.stack).slice(0, 800)}`
        : '';
    root.textContent = `Promise 錯誤：${reason}${stack}`;
    root.style.color = '#c00';
    root.style.fontSize = '14px';
    root.style.whiteSpace = 'pre-wrap';
    root.style.padding = '12px';
  }
  console.error('unhandled rejection', event.reason);
  reportError(event.reason);
});
const path = location.pathname.replace(/\/$/, '');
const query = new URLSearchParams(location.search);
const COMPANION = path === '/companion';
// Old links: 理財 lived in /app?view=finance; /note is an alias of /notes.
const target =
  ['/app', ''].includes(path) &&
  query.get('view') === 'finance' &&
  !query.get('path')
    ? `/finance${location.search}`
    : // The App icon starts at a bare /app: it opens the launcher, never 筆記.
      '';
if (target) location.replace(target);
else if (path === '/note')
  history.replaceState(
    history.state,
    '',
    `/notes${location.search}${location.hash}`
  );
else if (COMPANION && root) {
  // 陪伴 is its own small app: no notes, no drafts.
  void import('./companion/CompanionApp').then(({ CompanionApp }) => {
    root.classList.remove('cms-boot');
    root.removeAttribute('role');
    createRoot(root).render(<CompanionApp />);
  });
} else if (LAUNCHER && root) {
  root.classList.remove('cms-boot');
  root.removeAttribute('role');
  document.title = 'App';
  createRoot(root).render(<AppLauncher />);
}
if (root && !LAUNCHER && !COMPANION && !target) {
  root.setAttribute('role', 'status');
  setTimeout(() => {
    if (
      root?.classList.contains('cms-boot') &&
      root.textContent?.includes('準備本機草稿')
    ) {
      root.textContent = '載入逾時。請檢查網路連線或重新整理。';
      root.style.color = '#c00';
    }
  }, 20000);
  root.textContent = '正在準備本機草稿…';
  void initializeDraftSession()
    .then(() => {
      root.removeAttribute('role');
      root.classList.remove('cms-boot');
      root.removeAttribute('style');
      createRoot(root).render(
        <>
          <NotesPwaStatus />
          <CmsApp />
        </>
      );
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      root.textContent = `本機草稿初始化失敗：${message}`;
      console.error('draft init failed', error);
    });
}

if (import.meta.hot) import.meta.hot.send('cms:workspace');
