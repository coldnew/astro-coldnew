import en from 'emojibase-data/en/compact.json';
import github from 'emojibase-data/en/shortcodes/github.json';
import zh from 'emojibase-data/zh-hant/compact.json';
import { expect, test } from 'vitest';
import { buildEmojiIndex, searchEmoji } from './emoji-search';

const index = buildEmojiIndex(en as never, zh as never, github as never);
const first = (query: string) => searchEmoji(index, query)[0]?.emoji;

test('finds emoji by GitHub shortcode, English and Traditional Chinese names', () => {
  expect(first('smile')).toBe('😄');
  expect(first('+1')).toBe('👍');
  expect(first('tada')).toBe('🎉');
  expect(first('rocket')).toBe('🚀');
  expect(first('火箭')).toBe('🚀');
  expect(searchEmoji(index, '笑').length).toBeGreaterThan(3);
  expect(searchEmoji(index, 'heart').map((e) => e.emoji)).toContain('❤️');
  expect(searchEmoji(index, 'qqqqzz')).toEqual([]);
});

test('labels are Traditional Chinese and skin tone swatches are left out', () => {
  expect(index.find((entry) => entry.emoji === '🚀')?.label).toBe('火箭');
  expect(index.some((entry) => entry.emoji === '🏻')).toBe(false);
  expect(searchEmoji(index, 'face', 3)).toHaveLength(3);
});
