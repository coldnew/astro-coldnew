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
  opener: 'link' | 'mention';
};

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

/** Only a freshly typed opener opens the picker; old text stays inert. */
export function opensLinkTrigger(textBeforeCaret: string) {
  const trigger = findLinkTrigger(textBeforeCaret);
  return Boolean(trigger && trigger.query === '');
}
