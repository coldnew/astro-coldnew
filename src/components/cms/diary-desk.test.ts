import { describe, expect, it } from 'vitest';
import {
  deskColumns,
  diaryProgress,
  entryTime,
  rowDays,
  sameDate,
  weekDays,
  weekNumber,
} from './DiaryDesk';

describe('diary desk dates', () => {
  it('lists Monday to Sunday of a week', () => {
    expect(weekDays('2026-12-26')).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
  });

  it('moves a date to another year, skipping 2/29 in a common year', () => {
    expect(sameDate('2026-12-24', 2024)).toBe('2024-12-24');
    expect(sameDate('2024-02-29', 2025)).toBeUndefined();
  });

  it('keeps the columns when an earlier year is chosen', () => {
    const columns = deskColumns('2026-12-24', '2026-12-26');
    expect(deskColumns('2025-12-24', '2026-12-26')).toEqual(columns);
    expect(rowDays(columns, 2025)[0]).toBe('2025-12-21');
  });

  it('numbers weeks as ISO calendars do', () => {
    expect(weekNumber('2026-12-21')).toBe(52);
    expect(weekNumber('2026-01-01')).toBe(1);
    expect(weekNumber('2027-01-01')).toBe(53);
  });

  it('counts this year and every year', () => {
    expect(
      diaryProgress(['2024-03-01', '2026-01-02', '2026-02-01'], '2026-02-01')
    ).toEqual({ written: 2, elapsed: 32, earliest: '2024', total: 3 });
  });

  it('finds the first written time', () => {
    const entry = { day: '', path: '', id: '', markdown: '今天\n\n22:05 散步' };
    expect(entryTime(entry)).toBe('22:05');
  });
});
