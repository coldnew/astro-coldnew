import { expect, test } from 'vitest';
import { diaryDateLine, pastYears } from './DiaryApp';

const entry = (day: string) => ({
  day,
  path: `${day}.mdx`,
  id: day,
  markdown: 'x',
});

test('pastYears lists every earlier year back to the first written, newest first', () => {
  expect(
    pastYears('2026-12-24', [entry('2025-12-24'), entry('2022-12-24')]).map(
      ({ year, day, entry }) => [year, day, Boolean(entry)]
    )
  ).toEqual([
    [2025, '2025-12-24', true],
    [2024, '2024-12-24', false],
    [2023, '2023-12-24', false],
    [2022, '2022-12-24', true],
  ]);
  // Nothing earlier written: no strip.
  expect(pastYears('2026-12-24', [entry('2026-12-24')])).toEqual([]);
});

test('diaryDateLine shows the weekday and the lunar date', () => {
  expect(diaryDateLine('2026-12-24')).toBe('12月24日 星期四 · 農曆冬月16日');
});
