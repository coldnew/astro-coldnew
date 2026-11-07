/**
 * `<Bookmark url title description site image />`: a link card. The image is
 * a copy stored with the notes, so readers never load the third-party site.
 */
export function Bookmark({
  url = '',
  title,
  description,
  site,
  image,
}: {
  url?: string;
  title?: string;
  description?: string;
  site?: string;
  image?: string;
}) {
  if (!/^https?:\/\//i.test(url)) return null;
  let host = url;
  try {
    host = new URL(url).hostname;
  } catch {}
  return (
    <a
      className="note-bookmark not-prose"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="note-bookmark-text">
        <strong>{title || url}</strong>
        {description && <span>{description}</span>}
        <small>{site || host}</small>
      </span>
      {image && <img src={image} alt="" loading="lazy" decoding="async" />}
    </a>
  );
}
