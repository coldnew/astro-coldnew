// Full-screen viewer for an interactive diagram, like the image zoom. The
// page runs in a sandboxed iframe: its scripts work, but with an opaque
// origin it cannot read or change the page or the notes app around it.

let opener: HTMLElement | null = null;
// Back gesture closes the overlay on pages without their own router; the
// notes editor routes notes through history, so it opts out.
let ownsHistory = false;
const STATE = 'frame-viewer';

function onPop() {
  const dialog = document.querySelector<HTMLDialogElement>(
    'dialog.article-frame-viewer'
  );
  if (dialog?.open && ownsHistory) {
    ownsHistory = false;
    dialog.close();
  }
}

function viewer() {
  let dialog = document.querySelector<HTMLDialogElement>(
    'dialog.article-frame-viewer'
  );
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'article-frame-viewer';
  const bar = document.createElement('div');
  bar.className = 'article-frame-viewer-bar';
  const title = document.createElement('span');
  const external = document.createElement('a');
  external.target = '_blank';
  external.rel = 'noopener noreferrer';
  external.textContent = '在新分頁開啟';
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', '關閉互動圖');
  close.textContent = '×';
  close.addEventListener('click', () => dialog?.close());
  bar.append(title, external, close);
  dialog.append(bar);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog?.close();
  });
  dialog.addEventListener('close', () => {
    // The page behind the overlay never moved; unlock it where it was.
    document.documentElement.classList.remove('frame-viewer-open');
    if (ownsHistory) {
      ownsHistory = false;
      if (history.state?.[STATE]) history.back();
    }
    dialog?.querySelector('iframe')?.remove();
    opener?.focus({ preventScroll: true });
    opener = null;
  });
  window.addEventListener('popstate', onPop);
  document.body.append(dialog);
  return dialog;
}

/** Opens `href` in the overlay; returns false if it cannot (caller navigates). */
export function openFrameViewer(
  href: string,
  label: string,
  from?: HTMLElement | null,
  { backCloses = true }: { backCloses?: boolean } = {}
) {
  if (typeof HTMLDialogElement === 'undefined') return false;
  const dialog = viewer();
  // A new iframe per opening: re-navigating an existing one would add an
  // entry to the tab's history, so Back would step the frame, not close.
  dialog.querySelector('iframe')?.remove();
  const frame = document.createElement('iframe');
  frame.setAttribute(
    'sandbox',
    'allow-scripts allow-popups allow-popups-to-escape-sandbox'
  );
  frame.referrerPolicy = 'no-referrer';
  const frameUrl = new URL(href, document.baseURI);
  if (frameUrl.origin === location.origin) {
    frameUrl.searchParams.set(
      'viewerTheme',
      document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    );
  }
  const title = dialog.querySelector('.article-frame-viewer-bar span');
  const external = dialog.querySelector<HTMLAnchorElement>(
    '.article-frame-viewer-bar a'
  );
  if (!title || !external) return false;
  title.textContent = label;
  external.href = href;
  frame.title = label || '互動圖';
  frame.src = frameUrl.href;
  dialog.append(frame);
  opener = from ?? null;
  dialog.setAttribute('aria-label', label || '互動圖');
  // Scrolling past the diagram's end must not move the article behind it.
  document.documentElement.classList.add('frame-viewer-open');
  dialog.showModal();
  if (backCloses) {
    history.pushState({ ...history.state, [STATE]: true }, '');
    ownsHistory = true;
  }
  return true;
}
