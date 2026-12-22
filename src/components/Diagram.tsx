import type { CSSProperties } from 'react';

/** A valid width percentage (10–100), or undefined for the full column. */
export function diagramWidth(width?: string) {
  const percentage = Number(width);
  return width &&
    Number.isFinite(percentage) &&
    percentage >= 10 &&
    percentage <= 100
    ? Math.round(percentage)
    : undefined;
}

/** Same sizing rules as images: a percentage of the column, aligned. */
function diagramLayout(
  width?: string,
  align?: string
): CSSProperties | undefined {
  const percentage = diagramWidth(width);
  if (percentage === undefined || percentage === 100) return undefined;
  return {
    width: `${percentage}%`,
    marginLeft: align === 'left' ? 0 : 'auto',
    marginRight: align === 'right' ? 0 : 'auto',
  };
}

/**
 * An interactive diagram shown as a picture. Clicking opens the interactive
 * version in an overlay (src/scripts/frame-viewer.ts); without JavaScript it
 * is a plain link. Shared by the blog, the private preview and the editor.
 */
export function Diagram({
  src,
  image,
  darkImage,
  alt = '',
  caption,
  width,
  align = 'center',
}: {
  src: string;
  image: string;
  darkImage?: string;
  alt?: string;
  caption?: string;
  /** Preview width as a percentage of the column (10–100); full width when unset. */
  width?: string;
  align?: string;
}) {
  return (
    <figure className="note-diagram" style={diagramLayout(width, align)}>
      <a
        href={src}
        data-diagram=""
        target="_blank"
        rel="noopener noreferrer"
        title="開啟互動版"
      >
        <img
          className={darkImage ? 'note-diagram-light' : undefined}
          src={image}
          alt={alt}
          loading="lazy"
          decoding="async"
        />
        {darkImage && (
          <img
            className="note-diagram-dark"
            src={darkImage}
            alt={alt}
            loading="lazy"
            decoding="async"
          />
        )}
        <span className="note-diagram-hint" aria-hidden="true">
          點擊開啟互動版
        </span>
      </a>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
