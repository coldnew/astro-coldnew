import { ExternalCard, ExternalCardBody, ExternalCardFooter, ExternalCardHeader } from './ExternalCard';

export function ThreadsCard({
  url = '',
  author,
  handle,
  description,
  text,
  image,
  fetchedAt,
  align = 'left',
  width = 'compact',
}: {
  url?: string;
  author?: string;
  handle?: string;
  description?: string;
  text?: string;
  image?: string;
  fetchedAt?: string;
  align?: string;
  width?: string;
}) {
  if (!/^https?:\/\//i.test(url)) return null;
  const name = author?.trim()
    ? author
    : handle
      ? handle
      : 'Threads';
  const subtitle = author?.trim() && handle ? handle : '';
  const href = url;
  const profile = handle
    ? `https://www.threads.com/${handle.startsWith('@') ? handle : `@${handle}`}`
    : href;
  return (
    <ExternalCard
      className="threads-card"
      align={align}
      width={width}
      aria-label={`Threads 貼文：${name}`}
    >
      <ExternalCardHeader
        className="threads-card-header"
        avatarClassName="threads-card-avatar"
        name={name}
        subtitle={subtitle}
        avatar={undefined}
        profileUrl={profile}
        profileLabel={`${name} 的 Threads 個人頁`}
        sourceUrl={href}
        sourceLabel="在 Threads 開啟原始貼文"
        mark="@"
        controls={undefined}
      />
      <ExternalCardBody className="threads-card-body">
        {(description || text) && <p>{description || text}</p>}
        {image && !text && null}
        {image && (
          <a href={image} target="_blank" rel="noopener noreferrer">
            <img
              className="threads-card-image"
              src={image}
              alt={`${name} 的貼文圖片`}
              loading="lazy"
              decoding="async"
            />
          </a>
        )}
      </ExternalCardBody>
      <ExternalCardFooter className="threads-card-footer">
        {fetchedAt && (
          <span
            className="threads-card-provenance"
            title={`擷取於 ${fetchedAt}`}
          >
            原文快照
          </span>
        )}
        <a
          className="threads-card-source"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          在 Threads 查看原文 <span aria-hidden="true">↗</span>
        </a>
      </ExternalCardFooter>
    </ExternalCard>
  );
}
