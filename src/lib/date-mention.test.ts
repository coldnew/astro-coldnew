import { expect, test } from 'vitest';
import {
  couldBeDate,
  dateOptions,
  diaryToday,
  formatDay,
  formatDayAbsolute,
  isValidDay,
} from './date-mention';

// Saturday, 2026-11-07 (local time).
const today = new Date(2026, 10, 7, 23, 30);

test('empty query offers today, tomorrow and yesterday as local days', () => {
  expect(dateOptions('', today)).toEqual([
    { value: '2026-11-07', label: '今天' },
    { value: '2026-11-08', label: '明天' },
    { value: '2026-11-06', label: '昨天' },
  ]);
});

test('words, weekdays, offsets and typed dates', () => {
  const first = (q: string) => dateOptions(q, today)[0]?.value;
  expect(first('明')).toBe('2026-11-08');
  expect(first('tom')).toBe('2026-11-08');
  expect(first('後天')).toBe('2026-11-09');
  expect(first('週一')).toBe('2026-11-09');
  expect(first('星期六')).toBe('2026-11-07');
  expect(first('friday')).toBe('2026-11-13');
  expect(first('下週一')).toBe('2026-11-09');
  expect(first('下週五')).toBe('2026-11-13');
  expect(first('next sunday')).toBe('2026-11-15');
  expect(first('3天後')).toBe('2026-11-10');
  expect(first('in 10 days')).toBe('2026-11-17');
  expect(first('2027/1/3')).toBe('2027-01-03');
  expect(first('12-25')).toBe('2026-12-25');
  expect(dateOptions('2026-02-30', today)).toEqual([]);
  expect(dateOptions('會議', today)).toEqual([]);
  expect(dateOptions('一', today)).toEqual([]);
});

test('labels are relative in the editor and absolute on the Blog', () => {
  expect(formatDay('2026-11-07', today)).toBe('今天');
  expect(formatDay('2026-11-08', today)).toBe('明天');
  expect(formatDay('2026-12-25', today)).toBe('12月25日');
  expect(formatDay('2027-01-03', today)).toBe('2027年1月3日');
  expect(formatDayAbsolute('2026-11-07')).toBe('2026年11月7日');
  expect(isValidDay('2026-02-29')).toBe(false);
  expect(isValidDay('2028-02-29')).toBe(true);
});

test('partial input that may still become a date keeps the picker open', () => {
  for (const partial of [
    '下',
    '下週',
    '星',
    'tom',
    'next m',
    '2026/1',
    '3',
    '3天',
  ])
    expect(couldBeDate(partial, today), partial).toBe(true);
  for (const other of ['zzzz', '會議', 'john'])
    expect(couldBeDate(other, today), other).toBe(false);
});

test('the diary day ends at 04:00', () => {
  expect(diaryToday(new Date(2026, 11, 28, 3, 59))).toBe('2026-12-27');
  expect(diaryToday(new Date(2026, 11, 28, 4, 0))).toBe('2026-12-28');
  expect(diaryToday(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31');
});
