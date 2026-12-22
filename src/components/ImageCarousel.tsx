import type { ReactNode } from 'react';
import { imageCarouselVariant } from '../lib/image-carousel';

/**
 * Several images shown one at a time. Without JavaScript it is a
 * swipeable, scroll-snapping strip; `initCarousels` adds the arrows, dots
 * and keyboard keys. `variant="side-by-side"` is a static row instead.
 * The images stay ordinary authored MDX.
 */
export function ImageCarousel({
  children,
  variant: rawVariant,
}: {
  children?: ReactNode;
  variant?: string;
}) {
  const variant = imageCarouselVariant(rawVariant) ?? 'basic';
  if (variant === 'side-by-side')
    return (
      <div className="note-carousel" data-variant={variant}>
        <div className="note-carousel-track">{children}</div>
      </div>
    );
  return (
    <div className="note-carousel" data-carousel="" data-variant={variant}>
      <div
        className="note-carousel-track"
        role="region"
        aria-roledescription="carousel"
        aria-label="圖片輪播"
        tabIndex={0}
      >
        {children}
      </div>
      <button
        type="button"
        className="note-carousel-arrow prev"
        aria-label="上一張"
        hidden
      >
        ‹
      </button>
      <button
        type="button"
        className="note-carousel-arrow next"
        aria-label="下一張"
        hidden
      >
        ›
      </button>
      <div className="note-carousel-dots" hidden />
      <div className="note-carousel-thumbnails" hidden />
    </div>
  );
}
