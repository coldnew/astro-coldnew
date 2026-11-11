import { openFrameViewer } from './frame-viewer';

// Click-to-zoom for article images, shared by the published blog and the
// private preview so both behave the same. Mirrors the editor's viewer.

const SKIP = 'a, button, .external-card, [data-no-zoom]';

function zoomable(target: EventTarget | null): HTMLImageElement | null {
  if (!(target instanceof HTMLImageElement)) return null;
  if (!target.closest('.prose') || target.closest(SKIP)) return null;
  return target;
}

function viewer() {
  let dialog = document.querySelector<HTMLDialogElement>(
    'dialog.article-image-viewer'
  );
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'article-image-viewer';
  dialog.setAttribute('aria-label', '圖片檢視');
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', '關閉圖片檢視');
  close.textContent = '×';
  close.addEventListener('click', () => dialog?.close());
  dialog.append(close, document.createElement('img'));
  // A click on the backdrop or the enlarged image closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target instanceof HTMLImageElement)
      dialog?.close();
  });
  dialog.addEventListener('close', () => {
    const image = dialog?.querySelector('img');
    if (image) image.removeAttribute('src');
    opener?.focus({ preventScroll: true });
    opener = null;
  });
  document.body.append(dialog);
  return dialog;
}

let opener: HTMLImageElement | null = null;

function open(image: HTMLImageElement) {
  const dialog = viewer();
  const large = dialog.querySelector('img');
  if (!large) return;
  large.src = image.currentSrc || image.src;
  large.alt = image.alt;
  opener = image;
  dialog.showModal();
}

function mark(root: ParentNode) {
  for (const image of root.querySelectorAll<HTMLImageElement>('.prose img')) {
    if (!zoomable(image) || image.dataset.zoom) continue;
    image.dataset.zoom = 'true';
    image.tabIndex = 0;
    image.setAttribute('role', 'button');
    image.setAttribute(
      'aria-label',
      image.alt ? `放大圖片：${image.alt}` : '放大圖片'
    );
  }
}

export function initImageZoom() {
  if ((window as { __imageZoom?: boolean }).__imageZoom) return;
  (window as { __imageZoom?: boolean }).__imageZoom = true;
  document.addEventListener('click', (event) => {
    // Interactive diagrams open in the overlay; modifier clicks keep the
    // browser's own new-tab behavior.
    const diagram =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('a[data-diagram]')
        : null;
    if (
      diagram &&
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      openFrameViewer(
        diagram.href,
        diagram.querySelector('img')?.alt ?? '',
        diagram
      )
    ) {
      event.preventDefault();
      return;
    }
    const image = zoomable(event.target);
    if (!image) return;
    event.preventDefault();
    open(image);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const image = zoomable(event.target);
    if (!image) return;
    event.preventDefault();
    open(image);
  });
  mark(document);
}

if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', initImageZoom, { once: true });
else initImageZoom();
