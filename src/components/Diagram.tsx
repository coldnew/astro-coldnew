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
}: {
  src: string;
  image: string;
  darkImage?: string;
  alt?: string;
  caption?: string;
}) {
  return (
    <figure className="note-diagram">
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
