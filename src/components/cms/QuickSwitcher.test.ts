import { expect, test } from 'vitest';
import { matchCommands } from './QuickSwitcher';

const commands = [
  { id: 'a', label: '新增頁面', keywords: ['new', 'page'], run: () => {} },
  { id: 'b', label: '切換到深色', keywords: ['dark', 'theme'], run: () => {} },
];

test('commands match labels and keywords, case-insensitively', () => {
  expect(matchCommands(commands, '').map((c) => c.id)).toEqual(['a', 'b']);
  expect(matchCommands(commands, '深色').map((c) => c.id)).toEqual(['b']);
  expect(matchCommands(commands, 'NEW').map((c) => c.id)).toEqual(['a']);
  expect(matchCommands(commands, 'zzz')).toEqual([]);
});
