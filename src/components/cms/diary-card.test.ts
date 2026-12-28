import { expect, test } from 'vitest';
import { diaryCardTitle } from './DiaryApp';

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
