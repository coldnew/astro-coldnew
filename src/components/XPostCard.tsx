import {
  Children,
  cloneElement,
  isValidElement,
  type ReactNode,
  useId,
} from 'react';
import {
  ExternalCard,
  ExternalCardBody,
  ExternalCardFooter,
  ExternalCardHeader,
} from './ExternalCard';
import { type XPostLayout, xPostWidth } from './x-post-layout';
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
/** Links in the original as [label, address], whichever form it came in. */
function originalLinks(
  text: string | undefined,
  links: XPostLink[] | undefined,
  children: ReactNode
): [string, string][] {
  if (text !== undefined)
    return postLinks(text, links).map((link) => [
      text.slice(link.start, link.end),
      link.url,
    ]);
  const found: [string, string][] = [];
  const label = (node: ReactNode): string =>
    Children.toArray(node)
      .map((child) =>
        typeof child === 'string' || typeof child === 'number'
          ? String(child)
          : isValidElement<{ children?: ReactNode }>(child)
            ? label(child.props.children)
            : ''
      )
      .join('');
  const walk = (node: ReactNode) =>
    Children.forEach(node, (child) => {
      if (!isValidElement<{ children?: ReactNode; href?: string }>(child))
        return;
      if (typeof child.props.href === 'string')
        found.push([label(child.props.children), child.props.href]);
      else walk(child.props.children);
    });
  walk(children);
  return found;
}
/**
 * The translation keeps link texts such as `github.com/user/rep…` as they
 * are, so each one links to the same address as in the original.
 */
export function translationLinks(
  translation: string,
  original: [string, string][]
): XPostLink[] {
  const links: XPostLink[] = [];
  let from = 0;
  for (const [label, url] of original) {
    if (!label.trim()) continue;
    const start = translation.indexOf(label, from);
    if (start < 0) continue;
    links.push({ start, end: start + label.length, url });
    from = start + label.length;
  }
  return links;
}
/** As X words it: 西班牙語, 英語, 日語; Chinese posts are Simplified. */
function languageName(lang: string | undefined) {
  if (!lang) return '其他語言';
  if (lang === 'zh' || lang.startsWith('zh-')) return '簡體中文';
  try {
    const name =
      new Intl.DisplayNames(['zh-TW'], { type: 'language' }).of(lang) || lang;
    return name.replace(/文$/, '語');
  } catch {
    return lang;
  }
}
/**
 * Shows the Traditional Chinese translation first; the original is one
 * click away, as on X. A checkbox and CSS swap them, so it works without
 * scripts in the published blog too.
 */
function TranslatedBody({
  lang,
  translation,
  links,
  original,
}: {
  lang?: string;
  translation: string;
  links: XPostLink[];
  original: ReactNode;
}) {
  const id = useId();
  const from = languageName(lang);
  return (
    <div className="x-post-card-translated">
      <input
        id={id}
        type="checkbox"
        className="x-post-card-original-toggle"
        aria-label="顯示原文"
      />
      {/* Above the text, as on X: 譯自西班牙語 · 顯示原文. */}
      <p className="x-post-card-translation-note">
        <svg
          className="x-post-card-translation-icon"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          aria-hidden="true"
        >
          <path
            d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="x-post-card-translation-from">{`譯自${from}`}</span>
        <label htmlFor={id}>
          <span className="x-post-card-show-original">顯示原文</span>
          <span className="x-post-card-show-translation">顯示翻譯</span>
        </label>
      </p>
      <div className="x-post-card-translation" lang="zh-Hant-TW">
        <PostBody text={translation} links={links} />
      </div>
      <div className="x-post-card-original" lang={lang}>
        {original}
      </div>
    </div>
  );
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
    <div
      className="x-post-card-media"
      data-mixed={photos.length > 0 && video ? 'true' : undefined}
    >
      <div className="x-post-card-media-grid">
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
  lang,
  translation,
  children,
  align = 'left',
  width,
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
  lang?: string;
  translation?: string;
  children?: ReactNode;
}) {
  const images = postPhotos(photos);
  const movie = postVideo(video);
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
      width={xPostWidth(width, images.length > 0 && Boolean(movie))}
      aria-label={`X 貼文：${author}`}
    >
      <ExternalCardHeader
        className="x-post-card-header"
        avatarClassName="x-post-card-avatar"
        name={author}
        subtitle={handle}
        avatar={image}
        profileUrl={profile}
        profileLabel={`${author} 的 X 個人頁`}
        sourceUrl={href}
        sourceLabel="在 X 開啟原始貼文"
        mark="𝕏"
        controls={controls}
      />
      <ExternalCardBody className="x-post-card-body">
        {(() => {
          const original =
            text !== undefined ? (
              <PostBody text={text} links={links} />
            ) : (
              linkChildren(children)
            );
          return translation?.trim() ? (
            <TranslatedBody
              lang={lang}
              translation={translation}
              links={translationLinks(
                translation,
                originalLinks(text, links, children)
              )}
              original={original}
            />
          ) : (
            original
          );
        })()}
      </ExternalCardBody>
      <PostMedia
        author={author}
        photos={images}
        video={movie}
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
