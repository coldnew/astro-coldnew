import type { CSSProperties, ReactNode } from 'react';

/**
 * An interactive archify diagram (AI13). The HTML runs in a sandboxed
 * iframe with scripts but without same-origin, so it cannot read or change
 * the page, the blog or the notes app around it. Shared by the blog, the
 * private preview and the editor.
 */
export type ArchifyDiagramProps = {
  src: string;
  title?: string;
  type?: string;
  repo?: string;
  commit?: string;
  date?: string;
  height?: string;
  /** Editor-only controls after the source line. */
  actions?: ReactNode;
};

export const ARCHIFY_SANDBOX = 'allow-scripts';
const DEFAULT_HEIGHT = 560;

/**
 * What the source line shows: an https URL as host/path, anything else
 * (a local path) only by its last folder name, so no private path appears.
 */
export function repoLabel(repo = '') {
  const value = repo.trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:')
      return `${url.host}${url.pathname.replace(/\.git$/, '')}`;
  } catch {
    /* Not a URL. */
  }
  return value.replace(/\/+$/, '').split('/').at(-1) ?? '';
}

/** A public https repository link at the diagram's commit, when one exists. */
function repoHref(repo = '', commit = '') {
  try {
    const url = new URL(repo.trim());
    if (url.protocol !== 'https:') return '';
    const base = url.href.replace(/\.git$/, '').replace(/\/+$/, '');
    return /^[a-f0-9]{40}$/.test(commit) &&
      ['github.com', 'gitlab.com', 'gitee.com'].includes(url.host)
      ? `${base}/tree/${commit}`
      : base;
  } catch {
    return '';
  }
}

export function ArchifyDiagram({
  src,
  title = '',
  repo = '',
  commit = '',
  date = '',
  height = '',
  actions,
}: ArchifyDiagramProps) {
  const label = repoLabel(repo);
  const href = repoHref(repo, commit);
  const pixels = Number(height);
  const frameHeight =
    Number.isFinite(pixels) && pixels >= 240 && pixels <= 2000
      ? pixels
      : DEFAULT_HEIGHT;
  const name = title || '架構圖';
  return (
    <figure
      className="archify-diagram"
      style={{ '--archify-height': `${frameHeight}px` } as CSSProperties}
    >
      <div className="archify-diagram-frame">
        <iframe
          src={src}
          title={`互動圖：${name}`}
          sandbox={ARCHIFY_SANDBOX}
          referrerPolicy="no-referrer"
          loading="lazy"
        />
      </div>
      <figcaption>
        <strong>{name}</strong>
        {(label || commit || date) && (
          <span className="archify-diagram-source">
            {label &&
              (href ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {label}
                </a>
              ) : (
                <span>{label}</span>
              ))}
            {commit && <code title={commit}>{commit.slice(0, 7)}</code>}
            {date && <time dateTime={date}>{date}</time>}
          </span>
        )}
        <span className="archify-diagram-actions">
          <a href={src} target="_blank" rel="noopener noreferrer">
            開新分頁
          </a>
          {actions}
        </span>
      </figcaption>
    </figure>
  );
}
