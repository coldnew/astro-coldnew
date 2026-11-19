// @ts-check
/**
 * Calendar arithmetic on `YYYY-MM` months and `YYYY-MM-DD` dates. These are
 * calendar values, not instants: the result never depends on the time zone
 * of the machine. "Today" is the local calendar date (see `local-day.mjs`).
 */

const pad = (/** @type {number} */ value, size = 2) =>
  String(value).padStart(size, '0');

/**
 * The month `by` months after `month` (before it when negative).
 *
 * @param {string} month `YYYY-MM`
 * @param {number} by
 */
export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + by;
  return `${pad(Math.floor(index / 12), 4)}-${pad((((index % 12) + 12) % 12) + 1)}`;
}

/**
 * The last date of `month`.
 *
 * @param {string} month `YYYY-MM`
 */
export function monthEnd(month) {
  const [y, m] = month.split('-').map(Number);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  return `${month}-${pad(days)}`;
}

/**
 * The date `days` days after `date` (before it when negative).
 *
 * @param {string} date `YYYY-MM-DD`
 * @param {number} days
 */
export function addDays(date, days) {
  // UTC has no skipped or repeated days, so it counts calendar days.
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}
