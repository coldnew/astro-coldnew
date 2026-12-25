/** Shared public/private MDX rendering for authored image layout. */
import { isVideoSrc } from '../lib/image-files';
import { captionIncludesCredit, InlineLinks } from './InlineLinks';

export function NoteImage({
  src,
  alt = '',
  title,
  caption,
  credit,
  creditUrl,
  width,
  align = 'center',
}: {
  src: string;
  alt?: string;
  title?: string;
  caption?: string;
  credit?: string;
  creditUrl?: string;
  width?: string;
  align?: string;
}) {
  const percentage = Number(width);
  const size =
    Number.isFinite(percentage) && percentage >= 10 && percentage <= 100
      ? `${percentage}%`
      : 'fit-content';
  return (
    <figure
      style={{
        width: size,
        maxWidth: '100%',
        margin:
          align === 'left'
            ? '1.5em auto 1.5em 0'
            : align === 'right'
              ? '1.5em 0 1.5em auto'
              : '1.5em auto',
      }}
    >
      {isVideoSrc(src) ? (
        // biome-ignore lint/a11y/useMediaCaption: personal videos have no captions
        <video
          // #t=0.1: iOS shows the first frame instead of a black box.
          src={`${src}#t=0.1`}
          title={title || alt || undefined}
          aria-label={alt || title || '影片'}
          controls
          playsInline
          preload="metadata"
          style={{
            display: 'block',
            width: width ? '100%' : undefined,
            maxWidth: '100%',
            height: 'auto',
          }}
        />
      ) : (
        <img
          src={src}
          alt={alt}
          title={title}
          loading="lazy"
          style={{
            display: 'block',
            width: width ? '100%' : undefined,
            maxWidth: '100%',
            height: 'auto',
          }}
        />
      )}
      {(caption || credit) && (
        <figcaption
          style={{
            marginTop: 8,
            fontSize: 13,
            lineHeight: 1.5,
            color: '#787774',
            textAlign: 'center',
            overflowWrap: 'anywhere',
          }}
        >
          {caption && (
            <InlineLinks text={caption} credit={credit} creditUrl={creditUrl} />
          )}
          {credit && !captionIncludesCredit(caption ?? '', credit) ? (
            <>
              圖片來源：
              {creditUrl && /^https?:\/\//i.test(creditUrl) ? (
                <a href={creditUrl} target="_blank" rel="noopener noreferrer">
                  {credit}
                </a>
              ) : (
                credit
              )}
            </>
          ) : null}
        </figcaption>
      )}
    </figure>
  );
}
