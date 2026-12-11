/**
 * Meta descriptions for listing pages. Search engines flag short or repeated
 * descriptions, so a listing names the newest articles it links to, as many
 * as fit near `limit` characters (roughly one search-result snippet in CJK).
 */
export const DESCRIPTION_LIMIT = 150;

const length = (text: string) => [...text].length;

/** Shorter descriptions read as thin to search engines. */
export const DESCRIPTION_MIN = 70;

/**
 * `prefix：〈A〉、〈B〉等。` keeping whole titles within `limit`; names such as
 * tags are listed without the title brackets. A result shorter than
 * `DESCRIPTION_MIN` gets the `context` sentence, if one is given.
 */
export function describeWithTitles(
  prefix: string,
  titles: (string | undefined)[],
  limit = DESCRIPTION_LIMIT,
  { quoted = true, context }: { quoted?: boolean; context?: string } = {}
): string {
  const items = titles
    .map((title) => title?.trim())
    .filter(Boolean) as string[];
  let text = prefix;
  let used = 0;
  for (const title of items) {
    const item = quoted ? `〈${title}〉` : title;
    const next = `${text}${used ? '、' : '：'}${item}`;
    if (length(next) + 1 > limit) break;
    text = next;
    used += 1;
  }
  const result = `${text}${used && used < items.length ? '等' : ''}。`;
  return context && length(result) < DESCRIPTION_MIN
    ? `${result}${context}`
    : result;
}
