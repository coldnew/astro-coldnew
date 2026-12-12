import { expect, test } from 'vitest';
import { matchCommands, remoteResults } from './QuickSwitcher';

const commands = [
  { id: 'a', label: '新增頁面', keywords: ['new', 'page'], run: () => {} },
  { id: 'b', label: '切換到深色', keywords: ['dark', 'theme'], run: () => {} },
];

test('commands match labels and keywords, case-insensitively', () => {
  expect(matchCommands(commands, '').map((c) => c.id)).toEqual(['a', 'b']);
  expect(matchCommands(commands, '深色').map((c) => c.id)).toEqual(['b']);
  expect(matchCommands(commands, 'NEW').map((c) => c.id)).toEqual(['a']);
  expect(matchCommands(commands, 'zzz')).toEqual([]);
  // Each word on its own: label and keywords together.
  expect(matchCommands(commands, '切換 dark').map((c) => c.id)).toEqual(['b']);
  expect(matchCommands(commands, '新增 dark')).toEqual([]);
});

test('server hits keep their order and map onto loaded pages by workspace and id', () => {
  const page = (id: string, workspaceId: string) => ({
    id,
    workspaceId,
    title: id,
    path: `${id}.mdx`,
    modifiedAt: '',
  });
  const pages = [page('a', 'blog'), page('a', 'personal'), page('b', 'blog')];
  const snippet = { before: '', match: '內容', after: '' };
  const results = remoteResults(pages, [
    { id: 'b', workspaceId: 'blog', score: 55, snippet },
    { id: 'a', workspaceId: 'personal', score: 5 },
    { id: 'new', workspaceId: 'blog', score: 50 },
  ]);
  expect(results.map(({ page }) => [page.id, page.workspaceId])).toEqual([
    ['b', 'blog'],
    ['a', 'personal'],
  ]);
  expect(results[0]).toMatchObject({ score: 55, snippet });
});
