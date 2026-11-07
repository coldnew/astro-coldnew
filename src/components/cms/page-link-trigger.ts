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
  opener: 'link' | 'mention' | 'emoji';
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

export function findLinkTrigger(textBeforeCaret: string): LinkTrigger | null {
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
 * emoji name opens once it is long enough (the opener alone matches nothing).
 */
export function opensLinkTrigger(textBeforeCaret: string) {
  const trigger = findLinkTrigger(textBeforeCaret);
  return Boolean(
    trigger &&
      (trigger.query === '' ||
        (trigger.opener === 'emoji' &&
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
