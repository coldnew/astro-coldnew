import { cleanUrl } from '../lib/clean-url';

export type XPostLink = { start: number; end: number; url: string };

export function safePostLink(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 4096) return;
  try {
    const url = new URL(value);
    if (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      // Tracking added by X or the shared site (?s=20, ref_src, utm_*…).
      return cleanUrl(url.href);
  } catch {
    /* Untrusted embed links remain plain text. */
  }
}

/** Offsets use JavaScript strings, matching DOM/MDX text (including emoji). */
export function postLinks(
  text: string,
  supplied: XPostLink[] = []
): XPostLink[] {
  const result: XPostLink[] = [];
  const add = (link: XPostLink) => {
    if (!link || typeof link !== 'object') return;
    const url = safePostLink(link.url);
    if (
      url &&
      Number.isInteger(link.start) &&
      Number.isInteger(link.end) &&
      link.start >= 0 &&
      link.end > link.start &&
      link.end <= text.length &&
      !result.some((item) => item.start < link.end && item.end > link.start)
    )
      result.push({ ...link, url });
  };
  for (const link of supplied) add(link);
  for (const match of text.matchAll(
    /https?:\/\/[^\s<>"{}]+|(?<![\p{L}\p{N}_])(?:@[A-Za-z0-9_]{1,15}\b|#[\p{L}\p{N}_]+)/gu
  )) {
    const label = match[0].replace(/[.,;:!?，。；：！？)\]]+$/, '');
    add({
      start: match.index ?? 0,
      end: (match.index ?? 0) + label.length,
      url: label.startsWith('@')
        ? `https://x.com/${label.slice(1)}`
        : label.startsWith('#')
          ? `https://x.com/hashtag/${encodeURIComponent(label.slice(1))}`
          : label,
    });
  }
  return result.sort((a, b) => a.start - b.start);
}
