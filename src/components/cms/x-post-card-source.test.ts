import { expect, test } from 'vitest';
import { xPostCardSource } from './x-post-card-source';
import { writeXPostCard, type XPostSnapshot } from './x-post-model';

const post: XPostSnapshot = {
  author: 'monet',
  handle: '@monet_kitchen',
  timestamp: '2026-11-03',
  sourceUrl: 'https://x.com/monet_kitchen/status/2117641232197570933',
  fetchedAt: '2026-11-06T08:20:33.643Z',
  text: '台南牛肉湯',
};

test('a card alone, or followed by escaped AI notes', () => {
  expect(xPostCardSource(post)).toBe(writeXPostCard(post));
  expect(xPostCardSource(post, '  ')).toBe(writeXPostCard(post));
  expect(xPostCardSource(post, '重點 {x} <b>')).toBe(
    `${writeXPostCard(post)}\n\n### AI 整理\n\n重點 \\{x\\} \\<b\\>`
  );
});
