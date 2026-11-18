import { expect, test } from 'vitest';
import { insertMention, matchMentionPages, mentionAt } from './page-mention';

test('finds the @query right before the caret', () => {
  expect(mentionAt('請參考 @部署', 7)).toEqual({ start: 4, query: '部署' });
  expect(mentionAt('@', 1)).toEqual({ start: 0, query: '' });
  expect(mentionAt('mail@example', 12)).toBeNull();
  expect(mentionAt('@部署 之後', 7)).toBeNull();
});

test('matches live pages, title prefixes first, without excluded ones', () => {
  const pages = [
    { id: 'a', title: '舊的部署筆記' },
    { id: 'b', title: '部署流程' },
    { id: 'c', title: '部署（已刪除）', deletedAt: '2026-01-01' },
    { id: 'd', title: '部署清單' },
  ];
  expect(matchMentionPages(pages, '部署').map((page) => page.id)).toEqual([
    'b',
    'd',
    'a',
  ]);
  expect(
    matchMentionPages(pages, '部署', ['b']).map((page) => page.id)
  ).toEqual(['d', 'a']);
  expect(matchMentionPages(pages, '', [], 2)).toHaveLength(2);
});

test('replaces the typed mention with the page title', () => {
  expect(
    insertMention('看 @部 吧', { start: 2, query: '部' }, '部署流程')
  ).toEqual({ text: '看 「部署流程」 吧', caret: 8 });
});
