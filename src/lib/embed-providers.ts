/**
 * `<Embed url />` providers. Only these hosts are ever framed, and only
 * after the reader asks: until then the page shows a local card.
 */
export type EmbedTarget = {
  provider: string;
  /** The provider's own embed URL. */
  src: string;
  /** Width / height, or a fixed height in pixels. */
  ratio?: number;
  height?: number;
};

const id = (value: string | undefined, pattern = /^[\w-]{1,64}$/) =>
  value && pattern.test(value) ? value : null;

export function embedFor(value: unknown): EmbedTarget | null {
  let url: URL;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    return null;
  const host = url.hostname.replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  switch (host) {
    case 'youtube.com':
    case 'm.youtube.com':
    case 'youtu.be': {
      const video = id(
        host === 'youtu.be'
          ? parts[0]
          : parts[0] === 'shorts' || parts[0] === 'embed'
            ? parts[1]
            : (url.searchParams.get('v') ?? undefined),
        /^[\w-]{11}$/
      );
      return video
        ? {
            provider: 'YouTube',
            src: `https://www.youtube-nocookie.com/embed/${video}`,
            ratio: 16 / 9,
          }
        : null;
    }
    case 'vimeo.com': {
      const video = id(parts[0], /^\d{1,12}$/);
      return video
        ? {
            provider: 'Vimeo',
            src: `https://player.vimeo.com/video/${video}?dnt=1`,
            ratio: 16 / 9,
          }
        : null;
    }
    case 'codepen.io': {
      const [user, kind, pen] = parts;
      return id(user) && ['pen', 'embed'].includes(kind) && id(pen)
        ? {
            provider: 'CodePen',
            src: `https://codepen.io/${user}/embed/${pen}?default-tab=result`,
            height: 420,
          }
        : null;
    }
    case 'codesandbox.io': {
      const sandbox =
        parts[0] === 's' || parts[0] === 'embed' ? id(parts[1]) : null;
      return sandbox
        ? {
            provider: 'CodeSandbox',
            src: `https://codesandbox.io/embed/${sandbox}`,
            height: 500,
          }
        : null;
    }
    case 'figma.com':
      return ['file', 'design', 'proto', 'board'].includes(parts[0]) &&
        id(parts[1], /^[\w]{10,64}$/)
        ? {
            provider: 'Figma',
            src: `https://www.figma.com/embed?embed_host=notes&url=${encodeURIComponent(url.href)}`,
            ratio: 16 / 10,
          }
        : null;
    case 'open.spotify.com': {
      const [kind, item] = parts;
      return ['track', 'album', 'playlist', 'episode', 'show'].includes(kind) &&
        id(item, /^[A-Za-z0-9]{10,40}$/)
        ? {
            provider: 'Spotify',
            src: `https://open.spotify.com/embed/${kind}/${item}`,
            height: kind === 'track' || kind === 'episode' ? 152 : 380,
          }
        : null;
    }
    case 'loom.com':
      return parts[0] === 'share' && id(parts[1], /^[a-f0-9]{32}$/)
        ? {
            provider: 'Loom',
            src: `https://www.loom.com/embed/${parts[1]}`,
            ratio: 16 / 9,
          }
        : null;
    case 'google.com':
      return parts[0] === 'maps' &&
        parts[1] === 'embed' &&
        url.searchParams.has('pb')
        ? {
            provider: 'Google 地圖',
            src: `https://www.google.com/maps/embed?pb=${encodeURIComponent(url.searchParams.get('pb') ?? '')}`,
            ratio: 4 / 3,
          }
        : null;
    default:
      return null;
  }
}

export const EMBED_PROVIDERS =
  'YouTube、Vimeo、CodePen、CodeSandbox、Figma、Spotify、Loom、Google 地圖（嵌入網址）';

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string
  );

/**
 * The frame's first document: a local card whose link loads the provider
 * into the frame. No script, no third-party request until it is clicked.
 */
export function embedPlaceholder(target: EmbedTarget, title = '') {
  const label = title || target.provider;
  return `<!doctype html><meta charset="utf-8"><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#f1f1ef;font:14px system-ui,sans-serif;color:#37352f}@media (prefers-color-scheme:dark){body{background:#2f2f2f;color:#e6e6e6}}a{display:inline-flex;flex-direction:column;align-items:center;gap:6px;padding:16px 24px;border-radius:8px;color:inherit;text-decoration:none}a:hover,a:focus-visible{background:rgba(128,128,128,.18)}b{font-size:28px;line-height:1}small{opacity:.7}</style><a href="${escapeHtml(target.src)}"><b aria-hidden="true">▶</b><span>載入 ${escapeHtml(label)}</span><small>按下後才會連到 ${escapeHtml(target.provider)}</small></a>`;
}
