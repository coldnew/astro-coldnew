import { expect, test } from 'vitest';
import { diaryTags, linkDiaryTags } from './diary-tags';

test('diary tags are #words after a space or at a line start', () => {
  expect(
    diaryTags(
      '#旅行 去京都，#Food 很好吃。\n# 標題\n看 https://x.com/a#frag 和 (#家人)'
    )
  ).toEqual(['旅行', 'food', '家人']);
  expect(diaryTags('#  or ## 或 #')).toEqual([]);
});

test('tags become links the reading view turns into a search', () => {
  expect(linkDiaryTags('今天 #旅行。')).toBe('今天 [#旅行](page:#tag:旅行)。');
});
