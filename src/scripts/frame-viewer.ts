// Full-screen viewer for an interactive diagram, like the image zoom. The
// page runs in a sandboxed iframe: its scripts work, but with an opaque
// origin it cannot read or change the page or the notes app around it.

let opener: HTMLElement | null = null;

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
  const frame = document.createElement('iframe');
  frame.setAttribute(
    'sandbox',
    'allow-scripts allow-popups allow-popups-to-escape-sandbox'
  );
  frame.referrerPolicy = 'no-referrer';
  dialog.append(bar, frame);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog?.close();
  });
  dialog.addEventListener('close', () => {
    frame.removeAttribute('src');
    opener?.focus({ preventScroll: true });
    opener = null;
  });
  document.body.append(dialog);
  return dialog;
}

/** Opens `href` in the overlay; returns false if it cannot (caller navigates). */
export function openFrameViewer(
  href: string,
  label: string,
  from?: HTMLElement | null
) {
  if (typeof HTMLDialogElement === 'undefined') return false;
  const dialog = viewer();
  const frame = dialog.querySelector('iframe');
  const title = dialog.querySelector('.article-frame-viewer-bar span');
  const external = dialog.querySelector<HTMLAnchorElement>(
    '.article-frame-viewer-bar a'
  );
  if (!frame || !title || !external) return false;
  title.textContent = label;
  external.href = href;
  frame.title = label || '互動圖';
  frame.src = href;
  opener = from ?? null;
  dialog.setAttribute('aria-label', label || '互動圖');
  dialog.showModal();
  return true;
}
