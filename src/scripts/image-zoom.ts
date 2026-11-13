import { openFrameViewer } from './frame-viewer';

// Click-to-zoom for article images, shared by the published blog and the
// private preview so both behave the same. Mirrors the editor's viewer.
// When the zoomed image belongs to a carousel, a thumbnail strip (like the
// thumbnails carousel) is shown so the reader can move between images.

const SKIP = 'a, button, .external-card, [data-no-zoom]';

function zoomable(target: EventTarget | null): HTMLImageElement | null {
  if (!(target instanceof HTMLImageElement)) return null;
  if (!target.closest('.prose') || target.closest(SKIP)) return null;
  return target;
}

function carouselImages(image: HTMLImageElement): HTMLImageElement[] | null {
  const carousel = image.closest<HTMLElement>('.note-carousel');
  if (!carousel) return null;
  const track = carousel.querySelector<HTMLElement>('.note-carousel-track');
  if (!track) return null;
  const images = [...track.querySelectorAll<HTMLImageElement>('img')];
  return images.length > 1 ? images : null;
}

let opener: HTMLImageElement | null = null;
let currentImages: HTMLImageElement[] = [];
let currentIndex = 0;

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
  close.className = 'article-image-viewer-close';
  close.setAttribute('aria-label', '關閉圖片檢視');
  close.textContent = '×';
  close.addEventListener('click', () => dialog?.close());
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'article-image-viewer-prev';
  prev.setAttribute('aria-label', '上一張');
  prev.textContent = '‹';
  prev.addEventListener('click', (event) => {
    event.stopPropagation();
    if (currentImages.length) navigate(currentIndex - 1);
  });
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'article-image-viewer-next';
  next.setAttribute('aria-label', '下一張');
  next.textContent = '›';
  next.addEventListener('click', (event) => {
    event.stopPropagation();
    if (currentImages.length) navigate(currentIndex + 1);
  });
  const large = document.createElement('img');
  large.addEventListener('click', () => dialog?.close());
  const thumbs = document.createElement('div');
  thumbs.className = 'article-image-viewer-thumbs';
  dialog.append(close, prev, next, large, thumbs);
  // A click on the backdrop closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog?.close();
  });
  dialog.addEventListener('close', () => {
    const image = dialog?.querySelector('img');
    if (image) image.removeAttribute('src');
    thumbs.replaceChildren();
    thumbs.hidden = true;
    prev.hidden = true;
    next.hidden = true;
    opener?.focus({ preventScroll: true });
    opener = null;
    currentImages = [];
    currentIndex = 0;
  });
  dialog.addEventListener('keydown', (event) => {
    if (!currentImages.length) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      navigate(currentIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      navigate(currentIndex + 1);
    }
  });
  document.body.append(dialog);
  return dialog;
}

function navigate(index: number) {
  if (!currentImages.length) return;
  const list = currentImages;
  const target = list[Math.max(0, Math.min(list.length - 1, index))];
  if (!target) return;
  currentIndex = list.indexOf(target);
  const dialog = viewer();
  const large = dialog.querySelector<HTMLImageElement>(
    '.article-image-viewer > img'
  );
  if (large) {
    large.src = target.currentSrc || target.src;
    large.alt = target.alt;
  }
  const thumbs = dialog.querySelector<HTMLElement>(
    '.article-image-viewer-thumbs'
  );
  thumbs?.querySelectorAll('button').forEach((button, i) => {
    button.setAttribute('aria-current', String(i === currentIndex));
  });
}

function open(image: HTMLImageElement) {
  const dialog = viewer();
  const large = dialog.querySelector<HTMLImageElement>(
    '.article-image-viewer > img'
  );
  if (!large) return;
  const images = carouselImages(image);
  currentImages = images ?? [image];
  currentIndex = currentImages.indexOf(image);
  if (currentIndex < 0) currentIndex = 0;
  large.src = image.currentSrc || image.src;
  large.alt = image.alt;
  opener = image;

  const prev = dialog.querySelector<HTMLButtonElement>(
    '.article-image-viewer-prev'
  );
  const next = dialog.querySelector<HTMLButtonElement>(
    '.article-image-viewer-next'
  );
  const thumbs = dialog.querySelector<HTMLElement>(
    '.article-image-viewer-thumbs'
  );
  if (images && images.length > 1 && thumbs && prev && next) {
    prev.hidden = false;
    next.hidden = false;
    thumbs.hidden = false;
    thumbs.replaceChildren(
      ...images.map((img, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute(
          'aria-label',
          `顯示第 ${index + 1} 張，共 ${images.length} 張${img.alt ? `：${img.alt}` : ''}`
        );
        button.setAttribute('aria-current', String(index === currentIndex));
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          navigate(index);
        });
        const thumbnail = img.cloneNode(false) as HTMLImageElement;
        thumbnail.alt = '';
        thumbnail.setAttribute('aria-hidden', 'true');
        thumbnail.removeAttribute('srcset');
        thumbnail.removeAttribute('sizes');
        thumbnail.loading = 'lazy';
        const source = img.currentSrc || img.getAttribute('src');
        if (source) thumbnail.src = source;
        button.append(thumbnail);
        return button;
      })
    );
  } else {
    if (prev) prev.hidden = true;
    if (next) next.hidden = true;
    if (thumbs) {
      thumbs.hidden = true;
      thumbs.replaceChildren();
    }
  }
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
