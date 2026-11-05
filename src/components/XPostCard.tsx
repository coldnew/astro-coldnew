import type { ReactNode } from 'react';
/** Static fallback adapted from stock/src/components/report/XPostCard.astro. */
export function XPostCard({
  author,
  handle,
  timestamp,
  sourceUrl,
  fetchedAt,
  children,
}: {
  author: string;
  handle: string;
  timestamp: string;
  sourceUrl: string;
  fetchedAt?: string;
  children?: ReactNode;
}) {
  const href = /^https:\/\/(?:x|twitter)\.com\//.test(sourceUrl)
    ? sourceUrl
    : undefined;
  return (
    <article className="x-post-card" aria-label={`X 貼文：${author}`}>
      <header className="x-post-card-header">
        <span className="x-post-card-avatar" aria-hidden="true">
          {Array.from(author)[0]}
        </span>
        <div>
          <strong>{author}</strong>
          <span>{handle}</span>
        </div>
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          aria-label="在 X 開啟原始貼文"
        >
          𝕏
        </a>
      </header>
      <div className="x-post-card-body">{children}</div>
      <footer>
        <a href={href} target="_blank" rel="noreferrer noopener">
          <time dateTime={timestamp || undefined}>
            {timestamp || '發布時間未提供'}
          </time>
          <span>在 X 查看原文 ↗</span>
        </a>
        {fetchedAt && (
          <small>
            擷取於 {fetchedAt.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')}
          </small>
        )}
      </footer>
    </article>
  );
}
