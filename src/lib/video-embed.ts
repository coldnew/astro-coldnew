/** A video URL is data; it never becomes arbitrary iframe HTML. */
export function youtubeVideo(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port)
      return;
    const host = url.hostname;
    if (
      ![
        'youtube.com',
        'www.youtube.com',
        'm.youtube.com',
        'youtu.be',
        'youtube-nocookie.com',
        'www.youtube-nocookie.com',
      ].includes(host)
    )
      return;
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : url.pathname === '/watch'
          ? url.searchParams.get('v')
          : /^\/(?:embed|shorts)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
    if (!id || !/^[\w-]{11}$/.test(id)) return;
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
    const source = new URL(`https://www.youtube.com/watch?v=${id}`);
    const time = url.searchParams.get('start') ?? url.searchParams.get('t');
    if (time !== null) {
      const units = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(time);
      const seconds = /^\d+$/.test(time)
        ? Number(time)
        : units && time
          ? Number(units[1] || 0) * 3600 +
            Number(units[2] || 0) * 60 +
            Number(units[3] || 0)
          : NaN;
      if (!Number.isSafeInteger(seconds) || seconds < 0) return;
      if (seconds) {
        embed.searchParams.set('start', String(seconds));
        source.searchParams.set('t', `${seconds}s`);
      }
    }
    for (const key of ['end', 'cc_load_policy', 'cc_lang_pref', 'hl', 'rel']) {
      const setting = url.searchParams.get(key);
      if (setting !== null && /^[\w-]{1,20}$/.test(setting))
        embed.searchParams.set(key, setting);
    }
    return { id, embedUrl: embed.href, sourceUrl: source.href };
  } catch {
    return;
  }
}

export const LEGACY_VIDEO_ATTRIBUTES = new Set([
  'src',
  'title',
  'width',
  'height',
  'frameBorder',
  'frameborder',
  'allow',
  'allowFullScreen',
  'allowfullscreen',
  'referrerPolicy',
  'referrerpolicy',
  'loading',
]);
