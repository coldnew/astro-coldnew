const pad = (value) => String(value).padStart(2, '0');

/**
 * `YYYY-MM-DD` of `date` in this machine's time zone. A note written in
 * Taiwan at 07:00 belongs to that day, not to yesterday in UTC.
 * @param {Date} [date]
 */
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
