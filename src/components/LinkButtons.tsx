import '../styles/link-buttons.css';
type Props = {
  leftHref?: string;
  leftLabel?: string;
  rightHref?: string;
  rightLabel?: string;
};
const safe = (url: string) => /^(https?:\/\/|\/(?!\/)|#)/i.test(url);
/** Two navigation links, opposite sides on desktop and stacked on phones. */
export function LinkButtons({
  leftHref = '',
  leftLabel = '',
  rightHref = '',
  rightLabel = '',
}: Props) {
  const items = [
    [leftHref, leftLabel],
    [rightHref, rightLabel],
  ].filter(([href, label]) => safe(href) && label.trim());
  if (!items.length) return null;
  return (
    <nav className="note-link-buttons not-prose" aria-label="相關資源">
      {items.map(([href, label]) => (
        <a
          key={href}
          href={href}
          target={/^https?:/i.test(href) ? '_blank' : undefined}
          rel={/^https?:/i.test(href) ? 'noopener noreferrer' : undefined}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
