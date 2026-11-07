/** Blog calendar dates are always Taiwan dates, independent of the build host. */
export function blogCalendarDate(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}
export function blogYear(value: Date | string) {
  return blogCalendarDate(value).slice(0, 4);
}
