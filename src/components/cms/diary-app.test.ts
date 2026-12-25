import { expect, test } from 'vitest';
import {
  diaryDateLine,
  diaryMonths,
  diaryPhotos,
  diaryText,
  pastYears,
  searchSnippet,
} from './DiaryApp';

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

test('diary photos come out of the words and resolve beside the page', () => {
  const markdown =
    '<br />\n\n早上去海邊。\n\n<NoteImage src="2026-12-24/sea.jpg" alt="海" />\n\n![](./cat.png)\n';
  expect(diaryPhotos(markdown, 'diary/每日筆記/2026-12-24.mdx')).toEqual([
    `/api/workspace/assets?path=${encodeURIComponent('diary/每日筆記/2026-12-24/sea.jpg')}`,
    `/api/workspace/assets?path=${encodeURIComponent('diary/每日筆記/cat.png')}`,
  ]);
  expect(diaryText(markdown)).toBe('早上去海邊。');
});

test('search snippets centre on the first match', () => {
  const text = `${'甲'.repeat(60)}平安夜${'乙'.repeat(60)}`;
  const snippet = searchSnippet(text, '平安');
  expect(snippet.startsWith('…')).toBe(true);
  expect(snippet.endsWith('…')).toBe(true);
  expect(snippet).toContain('平安夜');
  expect(searchSnippet('短短一句', '找不到')).toBe('短短一句');
});

test('diaryMonths groups days by year and month, newest first', () => {
  expect(
    diaryMonths(['2025-12-24', '2026-12-25', '2026-09-27', '2026-12-24'])
  ).toEqual([
    {
      year: '2026',
      months: [
        { month: '12', days: ['2026-12-25', '2026-12-24'] },
        { month: '09', days: ['2026-09-27'] },
      ],
    },
    { year: '2025', months: [{ month: '12', days: ['2025-12-24'] }] },
  ]);
});
