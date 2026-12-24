import { createHash } from 'node:crypto';
import { SITE_TITLE } from '../consts';

export const SITE_AUTHOR = {
  name: 'Yen-Chin, Lee',
  url: 'https://coldnew.github.io/about/',
} as const;

/** Shared social card for pages that are not articles. */
export const DEFAULT_OG_IMAGE = '/og/site.png';

/** Search results show the site name after the page title, once. */
export function documentTitle(title: string): string {
  const clean = title.trim();
  if (!clean) return SITE_TITLE;
  return clean.includes(SITE_TITLE) ? clean : `${clean} | ${SITE_TITLE}`;
}

/**
 * Stable social-card path for an article; scripts/publish/seo-build.mjs renders the
 * file after the build. Paths are ASCII so every crawler fetches them as-is.
 */
export function ogImagePath(pathname?: string): string {
  if (!pathname) return DEFAULT_OG_IMAGE;
  const key = decodeURI(pathname).replace(/\/+$/, '');
  return `/og/${createHash('sha256').update(key).digest('hex').slice(0, 16)}.png`;
}
