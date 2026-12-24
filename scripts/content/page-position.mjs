// @ts-check
const DIGITS = '0123456789abcdef';
/**
 * @param {{ id: string, position?: unknown }} page
 * @returns {string}
 */
export function pagePosition(page) {
  if (
    typeof page.position === 'string' &&
    /^[0-9a-f]*[1-9a-f]$/.test(page.position)
  )
    return page.position;
  // Legacy pages have no position; derive a stable unique key without rewriting them.
  let key = LEGACY_KEYS.get(page.id);
  if (key === undefined) {
    key = `8${Array.from(new TextEncoder().encode(page.id), (byte) => byte.toString(16).padStart(2, '0')).join('')}8`;
    LEGACY_KEYS.set(page.id, key);
  }
  return key;
}
// Sorting compares keys O(n log n) times; derive each once.
/** @type {Map<string, string>} */
const LEGACY_KEYS = new Map();
/** @typedef {{ id: string, path: string, order?: number, position?: unknown }} OrderedPage */
/**
 * @param {OrderedPage} a
 * @param {OrderedPage} b
 */
export function comparePages(a, b) {
  const order = (a.order ?? 0) - (b.order ?? 0);
  if (order) return order;
  const left = pagePosition(a),
    right = pagePosition(b);
  return left < right ? -1 : left > right ? 1 : a.path.localeCompare(b.path);
}
/**
 * @param {string | undefined} before
 * @param {string | undefined} after
 */
export function positionBetween(before, after) {
  for (const key of [before, after])
    if (key !== undefined && !/^[0-9a-f]*[1-9a-f]$/.test(key))
      throw new Error('Invalid position');
  if (before !== undefined && after !== undefined && before >= after)
    throw new Error('Positions must be ordered');
  let result = '';
  let upper = after;
  for (let index = 0; ; index++) {
    const low = before?.[index] ? DIGITS.indexOf(before[index]) : 0;
    const high =
      upper === undefined
        ? 16
        : upper[index]
          ? DIGITS.indexOf(upper[index])
          : 0;
    if (high - low > 1) return result + DIGITS[Math.floor((low + high) / 2)];
    result += DIGITS[low];
    if (high > low) upper = undefined;
  }
}
