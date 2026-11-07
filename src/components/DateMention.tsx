import { formatDayAbsolute, isValidDay } from '../lib/date-mention';

/** `<Date value="2026-11-09" />` on the Blog: always the full date. */
export function DateMention({ value }: { value?: string }) {
  if (!isValidDay(value)) return <span>{value}</span>;
  return (
    <time className="note-date" dateTime={value}>
      {formatDayAbsolute(value)}
    </time>
  );
}
