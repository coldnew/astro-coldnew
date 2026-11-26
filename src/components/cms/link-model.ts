import { cleanUrl } from '../../lib/clean-url';
import { githubRepository } from '../../lib/github-card';
import { aiTextToMdx } from './ai-text';
import { normalizeXPostUrl } from './x-post-model';

/** What a pasted address can become as a card. */
export type LinkKind = 'x' | 'github' | 'threads' | 'web';

/** The address as written, without tracking, or '' when it is not http(s). */
export function linkAddress(value: string) {
  const text = value.trim();
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return '';
  } catch {
    return '';
  }
  return cleanUrl(text);
}

export function linkKind(url: string): LinkKind {
  try {
    normalizeXPostUrl(url);
    return 'x';
  } catch {
    /* Not an X post. */
  }
  try {
    githubRepository(url);
    return 'github';
  } catch {
    /* Not a GitHub repository. */
  }
  try {
    const parsed = new URL(url);
    if (/(^|\.)threads\.(com|net)$/.test(parsed.hostname)) return 'threads';
  } catch {
    /* Not a Threads post. */
  }
  return 'web';
}

export const LINK_CARD_LABEL: Record<LinkKind, string> = {
  x: 'X 貼文卡片',
  github: 'GitHub 卡片',
  threads: 'Threads 貼文卡片',
  web: '書籤卡片',
};

/** A paragraph holding one link, as MDX. */
export function linkParagraph(url: string, label = url) {
  const destination = url
    .replace(/[<>\\]/g, (character) => encodeURIComponent(character))
    .replace(/&/g, '&amp;');
  return `[${aiTextToMdx(label.trim() || url)}](<${destination}>)`;
}

/**
 * Replaces one editor block with MDX (a card becoming a link, a new link
 * becoming its card); the editor keeps every other block byte-exact.
 */
export function replaceBlock(
  blockId: string,
  source: string,
  options?: {
    summary?: string;
    url?: string;
    label?: string;
    warning?: string;
  }
) {
  document.dispatchEvent(
    new CustomEvent('cms:x-post-layout', {
      detail: { blockId, action: 'replace', source, ...options },
    })
  );
}
