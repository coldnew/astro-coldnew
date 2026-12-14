import {
  EMBED_PROVIDERS,
  embedFor,
  embedPlaceholder,
} from '../lib/embed-providers';

/**
 * `<Embed url title />`: a whitelisted provider in a frame that first shows
 * a local card; the provider loads only when the reader clicks it.
 */
export function Embed({
  url = '',
  title = '',
}: {
  url?: string;
  title?: string;
}) {
  const target = embedFor(url);
  if (!target)
    return (
      <p className="note-embed-unsupported">
        {url ? '這個網址不能嵌入' : '尚未設定嵌入網址'}（支援 {EMBED_PROVIDERS}
        ）
      </p>
    );
  return (
    <>
      <figure
        className="note-embed not-prose"
        style={
          target.ratio
            ? { aspectRatio: String(target.ratio) }
            : { height: `${target.height ?? 400}px` }
        }
      >
        <iframe
          title={title || target.provider}
          srcDoc={embedPlaceholder(target, title)}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
          allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-forms"
        />
      </figure>
      <p className="note-embed-source">
        <a href={url} target="_blank" rel="noopener noreferrer">
          {title || target.provider}（來源）
        </a>
      </p>
    </>
  );
}
