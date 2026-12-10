/** Arrows, dots and keys for `<ImageCarousel>`; safe to call repeatedly. */
export function initCarousels(root: ParentNode = document) {
  for (const carousel of root.querySelectorAll<HTMLElement>(
    '[data-carousel]:not([data-carousel-ready])'
  )) {
    const track = carousel.querySelector<HTMLElement>('.note-carousel-track');
    if (!track) continue;
    carousel.setAttribute('data-carousel-ready', '');
    const slides = () =>
      [...track.children].filter(
        (child): child is HTMLElement => child instanceof HTMLElement
      );
    const prev = carousel.querySelector<HTMLButtonElement>('.prev');
    const next = carousel.querySelector<HTMLButtonElement>('.next');
    const dots = carousel.querySelector<HTMLElement>('.note-carousel-dots');
    const thumbnails = carousel.querySelector<HTMLElement>(
      '.note-carousel-thumbnails'
    );
    const variant = carousel.dataset.variant ?? 'basic';
    const current = () => {
      const center = track.scrollLeft + track.clientWidth / 2;
      let best = 0;
      slides().forEach((slide, index) => {
        const middle = slide.offsetLeft + slide.offsetWidth / 2;
        const bestSlide = slides()[best];
        if (
          Math.abs(middle - center) <
          Math.abs(bestSlide.offsetLeft + bestSlide.offsetWidth / 2 - center)
        )
          best = index;
      });
      return best;
    };
    const go = (index: number) => {
      const list = slides();
      const target = list[Math.max(0, Math.min(list.length - 1, index))];
      if (!target) return;
      track.scrollTo({
        left: target.offsetLeft - (track.clientWidth - target.offsetWidth) / 2,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
    };
    const update = () => {
      const list = slides();
      const index = current();
      carousel.dataset.index = String(index);
      if (prev) prev.disabled = index === 0;
      if (next) next.disabled = index === list.length - 1;
      dots?.querySelectorAll('button').forEach((dot, i) => {
        dot.setAttribute('aria-current', String(i === index));
      });
      thumbnails?.querySelectorAll('button').forEach((thumbnail, i) => {
        thumbnail.setAttribute('aria-current', String(i === index));
      });
      list.forEach((slide, i) => {
        const offset = i - index;
        if (variant === 'coverflow') {
          const distance = Math.abs(offset);
          const rotation = offset === 0 ? 0 : Math.sign(offset) * -32;
          slide.dataset.carouselActive = String(i === index);
          slide.style.transform = `rotateY(${rotation}deg) scale(${Math.max(0.72, 1 - distance * 0.12)})`;
          slide.style.opacity = String(Math.max(0.36, 1 - distance * 0.28));
          slide.style.zIndex = String(100 - distance);
        } else {
          delete slide.dataset.carouselActive;
          slide.style.removeProperty('transform');
          slide.style.removeProperty('opacity');
          slide.style.removeProperty('z-index');
        }
      });
    };
    const list = slides();
    if (list.length > 1) {
      if (prev) prev.hidden = false;
      if (next) next.hidden = false;
      if (dots) {
        dots.hidden = false;
        dots.replaceChildren(
          ...list.map((_, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.setAttribute(
              'aria-label',
              `第 ${index + 1} 張，共 ${list.length} 張`
            );
            dot.addEventListener('click', () => go(index));
            return dot;
          })
        );
      }
      if (variant === 'thumbnails' && thumbnails) {
        thumbnails.hidden = false;
        thumbnails.setAttribute('role', 'group');
        thumbnails.setAttribute('aria-label', '輪播縮圖');
        thumbnails.replaceChildren(
          ...list.map((slide, index) => {
            const button = document.createElement('button');
            const image = slide.querySelector('img');
            const description = image?.alt.trim();
            button.type = 'button';
            button.setAttribute(
              'aria-label',
              `顯示第 ${index + 1} 張，共 ${list.length} 張${description ? `：${description}` : ''}`
            );
            button.addEventListener('click', () => go(index));
            if (image) {
              const thumbnail = image.cloneNode(false) as HTMLImageElement;
              thumbnail.alt = '';
              thumbnail.setAttribute('aria-hidden', 'true');
              thumbnail.removeAttribute('srcset');
              thumbnail.removeAttribute('sizes');
              thumbnail.loading = 'lazy';
              const source = image.currentSrc || image.getAttribute('src');
              if (source) thumbnail.src = source;
              button.append(thumbnail);
            } else {
              button.textContent = String(index + 1);
            }
            return button;
          })
        );
      }
    }
    prev?.addEventListener('click', () => go(current() - 1));
    next?.addEventListener('click', () => go(current() + 1));
    track.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') go(current() - 1);
      else if (event.key === 'ArrowRight') go(current() + 1);
      else return;
      event.preventDefault();
    });
    let frame = 0;
    track.addEventListener('scroll', () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    loadWhenNear(carousel);
    update();
  }
}

/**
 * Lazy images in a horizontal track never meet the viewport in WebKit, so
 * slides after the first stayed blank. Load every slide and thumbnail once
 * the carousel is about to scroll into view.
 */
function loadWhenNear(carousel: HTMLElement) {
  const load = () => {
    for (const image of carousel.querySelectorAll('img')) {
      if (image.loading !== 'lazy') continue;
      image.loading = 'eager';
    }
  };
  if (typeof IntersectionObserver === 'undefined') return load();
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    },
    { rootMargin: '800px 0px' }
  );
  observer.observe(carousel);
}
