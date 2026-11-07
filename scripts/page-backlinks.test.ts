import { expect, test } from 'vitest';
import { backlinks, excerpt, pageMentions } from './page-backlinks.mjs';

test('finds page links with their paragraph and ignores code and comments', () => {
  const mentions = pageMentions(
    [
      '研究 [Rust 筆記](page:rust) 的所有權。',
      '',
      '```md',
      '[not a link](page:rust)',
      '```',
      '',
      '`[inline](page:rust)`',
      '',
      '{/* [comment](page:rust) */}',
      '',
      '- 清單中的 [參考][r]',
      '',
      '[r]: page:rust',
      '',
      '<Callout type="note">提醒 [另一頁](page:other)</Callout>',
      '',
      '[外部](https://example.com/page:rust)',
    ].join('\n')
  );
  expect(
    mentions?.map(({ target, text, context }) => [target, text, context])
  ).toEqual([
    ['rust', 'Rust 筆記', '研究 Rust 筆記 的所有權。'],
    ['rust', '參考', '清單中的 參考'],
    ['other', '另一頁', '提醒 另一頁'],
  ]);
});

test('reports unparsable MDX instead of guessing', () => {
  expect(pageMentions('<Broken attr={ >[x](page:a)')).toBeNull();
  expect(pageMentions('<Broken attr={ >[x](page:a)', 'md')).toHaveLength(1);
});

test('collects backlinks per page, skipping self, trash and stale cache', () => {
  const page = (id: string, markdown: string, extra = {}) => ({
    id,
    title: id.toUpperCase(),
    path: `w/${id}.mdx`,
    workspaceId: 'w',
    revision: `${id}-1`,
    markdown,
    ...extra,
  });
  const cache = new Map();
  const pages = [
    page('t', '[self](page:t)'),
    page('b', 'B cites [T](page:t) twice: [again](page:t).'),
    page('a', 'A cites [T](page:t).'),
    page('d', '[T](page:t)', { deletedAt: '2026-11-01' }),
    page('x', 'no links'),
    page('bad', '<Broken a={ [T](page:t)'),
  ];
  const result = backlinks('t', pages, cache);
  expect(result.unreadable).toBe(1);
  expect(
    result.backlinks.map((item) => [item.id, item.mentions.length])
  ).toEqual([
    ['a', 1],
    ['b', 2],
  ]);
  expect(result.backlinks[1].mentions[1]).toMatchObject({
    text: 'again',
    excerpt: 'B cites T twice: again.',
  });
  // A new revision is reparsed; an unchanged one comes from the cache.
  pages[2] = { ...pages[2], revision: 'a-2', markdown: 'no longer linked' };
  expect(backlinks('t', pages, cache).backlinks.map((item) => item.id)).toEqual(
    ['b']
  );
});

test('excerpt keeps the link text in view', () => {
  const long = `${'前'.repeat(200)}目標連結${'後'.repeat(200)}`;
  const short = excerpt(long, '目標連結');
  expect(short).toContain('目標連結');
  expect(short.length).toBeLessThanOrEqual(162);
  expect(short.startsWith('…') && short.endsWith('…')).toBe(true);
});

test('links to a heading count as links to the page', () => {
  expect(
    pageMentions('見 [安裝](page:rust#安裝-npm)。')?.map((m) => m.target)
  ).toEqual(['rust']);
});
