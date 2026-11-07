import { expect, test } from 'vitest';
import { groupTasks, type IndexedTask } from './TasksView';

const task = (over: Partial<IndexedTask>): IndexedTask => ({
  pageId: 'p',
  title: 'Page',
  path: 'p.mdx',
  revision: 'r',
  workspaceId: 'w',
  line: 1,
  text: 't',
  checked: false,
  due: '',
  ...over,
});

test('tasks group into overdue, today, upcoming, per-page undated and done', () => {
  const groups = groupTasks(
    [
      task({ text: 'late', due: '2026-11-01', line: 1 }),
      task({ text: 'now', due: '2026-11-07', line: 2 }),
      task({ text: 'soon', due: '2026-11-20', line: 3 }),
      task({ text: 'a', pageId: 'p1', title: 'One', line: 4 }),
      task({ text: 'b', pageId: 'p2', title: 'Two', line: 5 }),
      task({ text: 'c', pageId: 'p1', title: 'One', line: 6 }),
      task({ text: 'old', checked: true, due: '2026-10-01', line: 7 }),
    ],
    '2026-11-07'
  );
  expect(groups.map((g) => [g.label, g.tasks.map((t) => t.text)])).toEqual([
    ['逾期', ['late']],
    ['今天', ['now']],
    ['接下來', ['soon']],
    ['One', ['a', 'c']],
    ['Two', ['b']],
    ['已完成', ['old']],
  ]);
});
