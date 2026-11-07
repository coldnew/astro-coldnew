/**
 * `<File>`, `<Pdf>` and `<Audio>`: attachments stored next to the page and
 * copied into the publication. Only http(s) and plain paths are linked.
 */
export const safeSrc = (src?: string) =>
  src &&
  (/^https?:\/\//i.test(src) ||
    (!/^[a-z][a-z\d+.-]*:/i.test(src) && !src.startsWith('//')))
    ? src
    : '';

export function formatBytes(value?: string | number) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${unit ? size.toFixed(size < 10 ? 1 : 0) : size} ${units[unit]}`;
}

export const fileName = (src: string) => {
  const last = src.split(/[?#]/)[0].split('/').pop() ?? src;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

export function FileCard({
  src,
  name,
  size,
}: {
  src?: string;
  name?: string;
  size?: string | number;
}) {
  const href = safeSrc(src);
  if (!href) return null;
  const label = name || fileName(href);
  return (
    <a className="note-file not-prose" href={href} download={label}>
      <span aria-hidden="true">📎</span>
      <span className="note-file-name">{label}</span>
      {formatBytes(size) && <small>{formatBytes(size)}</small>}
    </a>
  );
}

export function PdfEmbed({ src, title }: { src?: string; title?: string }) {
  const href = safeSrc(src);
  if (!href) return null;
  const label = title || fileName(href);
  return (
    <figure className="note-pdf not-prose">
      <object data={href} type="application/pdf" aria-label={label}>
        <a href={href}>{label}</a>
      </object>
      <figcaption>
        <a href={href} target="_blank" rel="noopener">
          {label}
        </a>
      </figcaption>
    </figure>
  );
}

export function AudioPlayer({ src, title }: { src?: string; title?: string }) {
  const href = safeSrc(src);
  if (!href) return null;
  return (
    <figure className="note-audio not-prose">
      {/* biome-ignore lint/a11y/useMediaCaption: user audio has no captions */}
      <audio controls preload="metadata" src={href} />
      {title && <figcaption>{title}</figcaption>}
    </figure>
  );
}
