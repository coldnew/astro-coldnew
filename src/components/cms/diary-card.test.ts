import { expect, test } from 'vitest';
import { diaryCardTitle, diaryExcerpt, periodRings } from './DiaryApp';

test('a day card is titled by its first written line, not the template heading or time', () => {
  expect(diaryCardTitle('## 今天\n\n21:05 吃了**拉麵**\n\n晚上散步')).toBe(
    '吃了拉麵'
  );
  expect(diaryCardTitle('## 今天\n\n![](./a.jpg)')).toBeUndefined();
  expect(diaryCardTitle('一'.repeat(50))).toBe(`${'一'.repeat(39)}…`);
  // The 補寫 note is a callout, not the title.
  expect(
    diaryCardTitle('> [!WARNING]\n> 這是事後回顧補寫的日記。\n\n在機場。')
  ).toBe('在機場。');
});

test('a card summary skips the template heading and the chat time stamps', () => {
  expect(
    diaryExcerpt(
      '## 今天\n\n10:00 probe\n\n10:57 下午去散步\n\n11:30\n\n晚上看書'
    )
  ).toBe('probe 下午去散步 晚上看書');
});

test('the card preview logic: the excerpt starts with the full title line', () => {
  const md =
    '玩了願景版 https://a.b/c 做出這個\n\n網址：[https://a.b/c](https://a.b/c)\n\n這邊寫';
  const line = diaryExcerpt(diaryCardTitle(md, Number.POSITIVE_INFINITY) ?? '');
  expect(diaryExcerpt(md).startsWith(line)).toBe(true);
  expect(diaryExcerpt(md).slice(line.length).trim()).toBe('網址： 這邊寫');
});

test('story circles: 今日, 本週, 上週 and 本月, only when written', () => {
  const day = (d: string) => ({
    day: d,
    path: `${d}.mdx`,
    id: d,
    markdown: 'x',
  });
  // 2026-12-28 is a Monday: 本週 is only today, 上週 is 12/21–12/27.
  const rings = periodRings(
    [
      day('2026-12-28'),
      day('2026-12-24'),
      day('2026-12-20'),
      day('2026-12-02'),
      day('2026-11-30'),
    ],
    '2026-12-28'
  );
  expect(
    rings.map((ring) => [ring.label, ring.entries.map((e) => e.day)])
  ).toEqual([
    ['今日', ['2026-12-28']],
    ['本週', ['2026-12-28']],
    ['上週', ['2026-12-24']],
    ['本月', ['2026-12-02', '2026-12-20', '2026-12-24', '2026-12-28']],
  ]);
  expect(periodRings([day('2026-11-30')], '2026-12-28')).toEqual([]);
});
