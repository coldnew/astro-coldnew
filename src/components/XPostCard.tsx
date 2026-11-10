import { Children, cloneElement, isValidElement, type ReactNode } from 'react';
import {
  ExternalCard,
  ExternalCardBody,
  ExternalCardFooter,
  ExternalCardHeader,
} from './ExternalCard';
import type { XPostLayout } from './x-post-layout';
import { postLinks, type XPostLink } from './x-post-links';
import { postLocalImage, postPhotos, postVideo } from './x-post-media';

function PostText({ text, links }: { text: string; links?: XPostLink[] }) {
  const parts: ReactNode[] = [];
  let cursor = 0,
    sequence = 0;
  const append = (value: string) =>
    value.split('\n').forEach((line, index) => {
      if (index) parts.push(<br key={`line-${sequence++}`} />);
      parts.push(line);
    });
  for (const link of postLinks(text, links)) {
    append(text.slice(cursor, link.start));
    parts.push(
      <a
        key={link.start}
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {text.slice(link.start, link.end)}
      </a>
    );
    cursor = link.end;
  }
  append(text.slice(cursor));
  return <>{parts}</>;
}
/** Match MDX paragraph spacing instead of rendering blank lines as double br. */
function PostBody({ text, links }: { text: string; links?: XPostLink[] }) {
  let offset = 0;
  return (
    <>
      {text.split(/(\n{2,})/).map((part) => {
        const start = offset;
        offset += part.length;
        if (!part || /^\n+$/.test(part)) return null;
        const localLinks = links
          ?.filter((link) => link.start >= start && link.end <= offset)
          .map((link) => ({
            ...link,
            start: link.start - start,
            end: link.end - start,
          }));
        return (
          <p key={start}>
            <PostText text={part} links={localLinks} />
          </p>
        );
      })}
    </>
  );
}
// Older MDX snapshots may contain plain URLs; preserve authored links and markup.
function linkChildren(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') return <PostText text={child} />;
    if (
      !isValidElement<{ children?: ReactNode; href?: string }>(child) ||
      child.props.href !== undefined ||
      ['a', 'code', 'pre'].includes(String(child.type))
    )
      return child;
    return cloneElement(child, {}, linkChildren(child.props.children));
  });
}
/** Copied photos and video from the post; nothing loads from X itself. */
function PostMedia({
  author,
  photos,
  video,
  poster,
  aspect,
  animated,
}: {
  author: string;
  photos: string[];
  video?: string;
  poster?: string;
  aspect?: string;
  animated: boolean;
}) {
  if (!photos.length && !video) return null;
  return (
    <div className="x-post-card-media">
      {photos.length > 0 && (
        <div className="x-post-card-photos" data-count={photos.length}>
          {photos.map((src, index) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer">
              <img
                src={src}
                alt={`${author} 的貼文圖片 ${index + 1}`}
                loading="lazy"
                decoding="async"
              />
            </a>
          ))}
        </div>
      )}
      {video && (
        <video
          className="x-post-card-video"
          src={video}
          poster={poster}
          controls={!animated}
          autoPlay={animated}
          loop={animated}
          muted={animated}
          playsInline
          preload="metadata"
          aria-label={animated ? `${author} 的動畫` : `${author} 的貼文影片`}
          style={aspect ? { aspectRatio: aspect } : undefined}
        />
      )}
    </div>
  );
}
export function XPostCard({
  author,
  handle,
  timestamp,
  sourceUrl,
  fetchedAt,
  avatar,
  text,
  links,
  children,
  align = 'left',
  width = 'compact',
  controls,
  photos,
  video,
  poster,
  videoAspect,
  animated,
}: XPostLayout & {
  /** Space-separated attachment paths in MDX, or a list. */
  photos?: string | string[];
  video?: string;
  poster?: string;
  videoAspect?: string;
  animated?: boolean | string;
  controls?: ReactNode;
  author: string;
  handle: string;
  timestamp: string;
  sourceUrl: string;
  fetchedAt?: string;
  avatar?: string;
  text?: string;
  links?: XPostLink[];
  children?: ReactNode;
}) {
  const href = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_/]+/.test(sourceUrl)
    ? sourceUrl
    : undefined;
  const profile = /^@[A-Za-z0-9_]{1,15}$/.test(handle)
    ? `https://x.com/${handle.slice(1)}`
    : href;
  const image =
    avatar && !/^(?:[a-z]+:|\/\/)/i.test(avatar) ? avatar : undefined;
  const date =
    timestamp && Number.isFinite(Date.parse(timestamp))
      ? new Intl.DateTimeFormat('zh-TW', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(timestamp))
      : timestamp;
  return (
    <ExternalCard
      className="x-post-card"
      align={align}
      width={width}
      aria-label={`X 貼文：${author}`}
    >
      <ExternalCardHeader className="x-post-card-header">
        <a
          className="external-card-avatar-link x-post-card-avatar-link"
          href={profile}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${author} 的 X 個人頁`}
        >
          {image ? (
            <img
              className="external-card-avatar x-post-card-avatar"
              src={image}
              alt={`${author} 頭像`}
              width="24"
              height="24"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span
              className="external-card-avatar x-post-card-avatar"
              aria-hidden="true"
            >
              {Array.from(author)[0]}
            </span>
          )}
        </a>
        <a
          className="external-card-identity x-post-card-author"
          href={profile}
          target="_blank"
          rel="noopener noreferrer"
        >
          <strong>{author}</strong>
          <span>{handle}</span>
        </a>
        {controls}
        <a
          className="external-card-mark x-post-card-mark"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="在 X 開啟原始貼文"
        >
          𝕏
        </a>
      </ExternalCardHeader>
      <ExternalCardBody className="x-post-card-body">
        {text !== undefined ? (
          <PostBody text={text} links={links} />
        ) : (
          linkChildren(children)
        )}
      </ExternalCardBody>
      <PostMedia
        author={author}
        photos={postPhotos(photos)}
        video={postVideo(video)}
        poster={postLocalImage(poster)}
        aspect={
          videoAspect && /^\d{1,4}\/\d{1,4}$/.test(videoAspect)
            ? videoAspect.replace('/', ' / ')
            : undefined
        }
        animated={animated === true || animated === 'true'}
      />
      <ExternalCardFooter className="x-post-card-footer">
        {date && (
          <a href={href} target="_blank" rel="noopener noreferrer">
            <time dateTime={timestamp}>{date}</time>
          </a>
        )}
        <a
          className="x-post-card-source"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          在 X 查看原文 <span aria-hidden="true">↗</span>
        </a>
        {fetchedAt && (
          <span
            className="x-post-card-provenance"
            title={`擷取於 ${fetchedAt}`}
          >
            原文快照
          </span>
        )}
      </ExternalCardFooter>
    </ExternalCard>
  );
}
