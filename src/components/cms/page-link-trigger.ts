import { couldBeDate } from '../../lib/date-mention';

/**
 * `[[` (or full-width `【【` from IME) and `@`/`＠` followed by the query, up
 * to the caret. `@` only counts at the start or after a space or punctuation,
 * so e-mail addresses never open the picker.
 */
const BRACKETS = ['[[', '【【'];
const AT = ['@', '＠'];

export type LinkTrigger = {
  start: number;
  query: string;
  opener: 'link' | 'mention' | 'emoji' | 'tag';
};

/**
 * `:smile` / `:笑`: a colon starting a word, then a short name. Times
 * (10:30), URLs (https:) and smileys (`:)`) never match.
 */
function emojiTrigger(text: string): LinkTrigger | null {
  const start = text.lastIndexOf(':');
  if (start < 0) return null;
  const before = text[start - 1];
  if (start > 0 && /[\p{L}\p{N}_:/]/u.test(before ?? '')) return null;
  const query = text.slice(start + 1);
  if (!/^[\p{L}\p{N}_+-]{1,30}$/u.test(query)) return null;
  const cjk = /\p{Script=Han}/u.test(query);
  return query.length >= (cjk ? 1 : 2)
    ? { start, query, opener: 'emoji' }
    : null;
}

/**
 * 日記's `#旅行`: a `#` where a diary tag may start (line start, a space or
 * punctuation, as in `DIARY_TAG`), then the tag typed so far.
 */
function tagTrigger(text: string): LinkTrigger | null {
  const start = text.lastIndexOf('#');
  if (start < 0) return null;
  if (start > 0 && !/[\s(（，。、！？；：,;!?]/u.test(text[start - 1] ?? ''))
    return null;
  const query = text.slice(start + 1);
  return /^[^\s#.,，。、！？!?:;；：()（）[\]{}<>「」『』"'`*_~]{0,40}$/u.test(
    query
  )
    ? { start, query, opener: 'tag' }
    : null;
}

/** `tags`: also `#tag` (日記 only; notes keep frontmatter tags). */
export function findLinkTrigger(
  textBeforeCaret: string,
  { tags = false } = {}
): LinkTrigger | null {
  let best: LinkTrigger | null = null;
  for (const opener of BRACKETS) {
    const start = textBeforeCaret.lastIndexOf(opener);
    if (start >= 0 && (!best || start > best.start))
      best = { start, query: textBeforeCaret.slice(start + 2), opener: 'link' };
  }
  for (const opener of AT) {
    const start = textBeforeCaret.lastIndexOf(opener);
    const before = textBeforeCaret[start - 1];
    if (
      start >= 0 &&
      (!best || start > best.start) &&
      (start === 0 || !/[\p{L}\p{N}_.-]/u.test(before ?? ''))
    )
      best = {
        start,
        query: textBeforeCaret.slice(start + 1),
        opener: 'mention',
      };
  }
  const emoji = emojiTrigger(textBeforeCaret);
  if (emoji && (!best || emoji.start > best.start)) best = emoji;
  const tag = tags ? tagTrigger(textBeforeCaret) : null;
  if (tag && (!best || tag.start > best.start)) best = tag;
  if (!best) return null;
  // Closing brackets or long text mean the user is not choosing a page.
  if (
    best.opener === 'link' &&
    (/[\]】\n]/.test(best.query) || best.query.length > 80)
  )
    return null;
  // A mention ends at a line break, a second space or 40 characters.
  if (
    best.opener === 'mention' &&
    (/\n| {2}/.test(best.query) || best.query.length > 40)
  )
    return null;
  return best;
}

/**
 * Only a freshly typed opener opens the picker; old text stays inert. An
 * emoji name or a tag also opens while it is typed right up to the caret.
 */
export function opensLinkTrigger(
  textBeforeCaret: string,
  { tags = false } = {}
) {
  const trigger = findLinkTrigger(textBeforeCaret, { tags });
  return Boolean(
    trigger &&
      (trigger.query === '' ||
        // A keyboard may commit `#冬` or `:smile` at once, opener included.
        ((trigger.opener === 'emoji' || trigger.opener === 'tag') &&
          trigger.start + 1 + trigger.query.length === textBeforeCaret.length))
  );
}

/**
 * `[[Page#heading`: the page part and the heading filter. `[[#heading`
 * (empty page part) is a heading on the page being edited.
 */
export function headingQuery(query: string) {
  const at = query.indexOf('#');
  return at < 0
    ? null
    : { page: query.slice(0, at).trim(), heading: query.slice(at + 1).trim() };
}

/** Page and heading link targets: `page:ID#slug`, or `#slug` on this page. */
export function splitPageLink(url: string) {
  const match = /^page:([^?#\s]+)(?:#(.*))?$/.exec(url);
  return match ? { id: match[1], fragment: match[2] ?? '' } : null;
}

/**
 * A trigger that can only be ordinary text, so the picker stays closed:
 * `:name` with no emoji once the list has loaded (`hasEmoji` null until
 * then), a `#tag` no known tag starts like (a new tag), and an `@word`
 * that is neither a date nor a page title (e.g. a handle).
 */
export function triggerIsText(
  trigger: LinkTrigger,
  {
    hasEmoji,
    tags,
    hasPage,
  }: {
    hasEmoji: ((query: string) => boolean) | null;
    tags: { tag: string }[] | null;
    hasPage: (query: string) => boolean;
  }
) {
  const { opener, query } = trigger;
  if (opener === 'emoji') return Boolean(hasEmoji && !hasEmoji(query));
  if (opener === 'tag')
    return Boolean(
      tags &&
        (!tags.length || query) &&
        !tags.some((item) => item.tag.startsWith(query.toLowerCase()))
    );
  if (opener === 'mention')
    return Boolean(query.trim() && !couldBeDate(query) && !hasPage(query));
  return false;
}
