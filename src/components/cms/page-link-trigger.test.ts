import { describe, expect, it } from 'vitest';
import {
  findLinkTrigger,
  opensLinkTrigger,
  triggerIsText,
} from './page-link-trigger';

it('reads the query after the latest opener', () => {
  expect(findLinkTrigger('參考 [[Rust')).toEqual({
    start: 3,
    query: 'Rust',
    opener: 'link',
  });
  expect(findLinkTrigger('a [[x]] then [[ab')).toMatchObject({
    start: 13,
    query: 'ab',
  });
  expect(findLinkTrigger('用 【【筆記')).toMatchObject({
    start: 2,
    query: '筆記',
  });
  expect(findLinkTrigger('[[done]]')).toBeNull();
  expect(findLinkTrigger('no opener')).toBeNull();
  expect(findLinkTrigger(`[[${'x'.repeat(81)}`)).toBeNull();
});

it('@ mentions start a word, never inside e-mail addresses', () => {
  expect(findLinkTrigger('會議 @明天')).toEqual({
    start: 3,
    query: '明天',
    opener: 'mention',
  });
  expect(findLinkTrigger('@')).toMatchObject({ start: 0, query: '' });
  expect(findLinkTrigger('寄給，＠王')).toMatchObject({
    opener: 'mention',
    query: '王',
  });
  expect(findLinkTrigger('next monday @next mon')).toMatchObject({
    query: 'next mon',
  });
  expect(findLinkTrigger('mail me@example.com')).toBeNull();
  expect(findLinkTrigger('會議@明天')).toBeNull();
  expect(findLinkTrigger('@a  b')).toBeNull();
  expect(findLinkTrigger(`@${'x'.repeat(41)}`)).toBeNull();
  // The later opener wins.
  expect(findLinkTrigger('[[a @b')).toMatchObject({
    opener: 'mention',
    query: 'b',
  });
});

it('opens only right after typing the opener', () => {
  expect(opensLinkTrigger('text [[')).toBe(true);
  expect(opensLinkTrigger('text 【【')).toBe(true);
  expect(opensLinkTrigger('text @')).toBe(true);
  expect(opensLinkTrigger('a@')).toBe(false);
  expect(opensLinkTrigger('text [[a')).toBe(false);
  expect(opensLinkTrigger('[')).toBe(false);
});

it(': opens emoji search for names, not times, URLs or smileys', () => {
  expect(findLinkTrigger('好棒 :tada')).toEqual({
    start: 3,
    query: 'tada',
    opener: 'emoji',
  });
  expect(findLinkTrigger(':笑')).toMatchObject({
    opener: 'emoji',
    query: '笑',
  });
  expect(findLinkTrigger(':+1')).toMatchObject({ query: '+1' });
  expect(findLinkTrigger('start :t')).toBeNull();
  expect(findLinkTrigger('at 10:30')).toBeNull();
  expect(findLinkTrigger('https://x')).toBeNull();
  expect(findLinkTrigger('note:todo')).toBeNull();
  expect(findLinkTrigger('ok :)')).toBeNull();
  expect(findLinkTrigger(':smile done')).toBeNull();
  expect(opensLinkTrigger('x :ta')).toBe(true);
});

it('splits [[Page#heading queries and page:ID#slug links', async () => {
  const { headingQuery, splitPageLink } = await import('./page-link-trigger');
  expect(headingQuery('Rust 筆記#安裝')).toEqual({
    page: 'Rust 筆記',
    heading: '安裝',
  });
  expect(headingQuery('#')).toEqual({ page: '', heading: '' });
  expect(headingQuery('Rust')).toBeNull();
  expect(splitPageLink('page:abc#x-1')).toEqual({ id: 'abc', fragment: 'x-1' });
  expect(splitPageLink('page:abc')).toEqual({ id: 'abc', fragment: '' });
  expect(splitPageLink('https://a')).toBeNull();
});

it('offers 日記 tags after # only when asked, where a tag can start', () => {
  const tags = { tags: true };
  expect(findLinkTrigger('去京都，#美', tags)).toEqual({
    start: 4,
    query: '美',
    opener: 'tag',
  });
  expect(opensLinkTrigger('今天 #', tags)).toBe(true);
  expect(opensLinkTrigger('今天 #冬', tags)).toBe(true);
  // Notes keep frontmatter tags, so # is plain text there.
  expect(findLinkTrigger('今天 #美')).toBeNull();
  // Not inside a word, and a heading's `# ` or a finished tag closes it.
  expect(findLinkTrigger('C#', tags)).toBeNull();
  expect(findLinkTrigger('# 標題', tags)).toBeNull();
  expect(findLinkTrigger('#旅行 好玩', tags)).toBeNull();
});

describe('triggerIsText', () => {
  const none = { hasEmoji: null, tags: null, hasPage: () => false };
  const at = (opener: 'emoji' | 'tag' | 'mention' | 'link', query: string) =>
    ({ start: 0, query, opener }) as const;
  it('keeps the picker for emoji until the list loads, then only on a match', () => {
    expect(triggerIsText(at('emoji', 'smil'), none)).toBe(false);
    const hasEmoji = (q: string) => q === 'smil';
    expect(triggerIsText(at('emoji', 'smil'), { ...none, hasEmoji })).toBe(
      false
    );
    expect(triggerIsText(at('emoji', 'zzz'), { ...none, hasEmoji })).toBe(true);
  });
  it('treats a tag nothing starts like as a new tag', () => {
    const tags = [{ tag: '旅行' }];
    expect(triggerIsText(at('tag', '旅'), { ...none, tags })).toBe(false);
    expect(triggerIsText(at('tag', '工作'), { ...none, tags })).toBe(true);
    expect(triggerIsText(at('tag', ''), { ...none, tags: [] })).toBe(true);
    expect(triggerIsText(at('tag', ''), { ...none, tags })).toBe(false);
  });
  it('treats @word that is no date or page as text', () => {
    expect(triggerIsText(at('mention', 'someone'), none)).toBe(true);
    expect(triggerIsText(at('mention', '明天'), none)).toBe(false);
    expect(
      triggerIsText(at('mention', 'Plan'), { ...none, hasPage: () => true })
    ).toBe(false);
    expect(triggerIsText(at('mention', ''), none)).toBe(false);
    expect(triggerIsText(at('link', 'x'), none)).toBe(false);
  });
});
