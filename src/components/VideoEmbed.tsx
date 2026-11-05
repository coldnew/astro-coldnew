import { youtubeVideo } from '../lib/video-embed';

export type VideoEmbedProps = { url: string; title?: string; caption?: string };
export function VideoEmbed({
  url,
  title = 'YouTube 影片',
  caption,
  interactive = true,
}: VideoEmbedProps & { interactive?: boolean }) {
  const video = youtubeVideo(url);
  return (
    <figure className="note-video">
      <div className="note-video-frame">
        {video ? (
          <iframe
            src={video.embedUrl}
            title={title || 'YouTube 影片'}
            width="640"
            height="360"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            tabIndex={interactive ? 0 : -1}
            style={interactive ? undefined : { pointerEvents: 'none' }}
          />
        ) : (
          <div className="note-video-empty">
            {url ? '此影片網址尚不支援' : '加入 YouTube 網址以嵌入影片'}
          </div>
        )}
      </div>
      {caption && (
        <figcaption className="note-video-caption">{caption}</figcaption>
      )}
      {video && (
        <a
          className="note-video-source"
          href={video.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          在 YouTube 開啟 ↗
        </a>
      )}
    </figure>
  );
}
