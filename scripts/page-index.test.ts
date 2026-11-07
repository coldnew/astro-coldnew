import { expect, test, vi } from 'vitest';
import { createPageIndex, extractPage } from './page-index.mjs';

test('extracts links, headings, tasks with due dates and date mentions', () => {
  const facts = extractPage(
    [
      '# 計畫',
      '',
      '見 [規格](page:spec) 與 [參考][r]。',
      '',
      '[r]: page:ref',
      '',
      '## 待辦 A',
      '',
      '- [ ] 寫測試 <Date value="2026-11-09" />',
      '  - [x] 子項目',
      '- [x] 已完成',
      '- 普通項目',
      '',
      '```md',
      '- [ ] 程式碼裡的不算 [x](page:no)',
      '```',
      '',
      '會議 <Date value="2026-11-07" />，壞日期 <Date value="明天" />',
      '',
      '## 待辦 A',
    ].join('\n')
  );
  expect(facts.parsed).toBe(true);
  expect(facts.links.sort()).toEqual(['ref', 'spec']);
  expect(facts.headings).toEqual([
    { depth: 1, text: '計畫', slug: '計畫' },
    { depth: 2, text: '待辦 A', slug: '待辦-a' },
    { depth: 2, text: '待辦 A', slug: '待辦-a-1' },
  ]);
  expect(facts.tasks).toEqual([
    { checked: false, text: '寫測試', line: 9, due: '2026-11-09' },
    { checked: true, text: '子項目', line: 10, due: '' },
    { checked: true, text: '已完成', line: 11, due: '' },
  ]);
  expect(facts.dates).toEqual(['2026-11-07', '2026-11-09']);
});

test('invalid MDX yields no facts instead of guesses; .md parses as Markdown', () => {
  expect(extractPage('<Broken')).toMatchObject({ parsed: false, tasks: [] });
  expect(extractPage('- [ ] a {b}', 'md').tasks).toHaveLength(1);
});

test('the index parses only changed pages and queries tasks and links', async () => {
  const pages = [
    {
      id: 'a',
      revision: '1',
      title: 'A',
      path: 'w/a.mdx',
      workspaceId: 'w',
      markdown: '- [ ] 晚點 \n- [ ] 先做 <Date value="2026-11-08" />\n',
    },
    {
      id: 'b',
      revision: '1',
      title: 'B',
      path: 'x/b.mdx',
      workspaceId: 'x',
      markdown: '[A](page:a)\n\n- [x] 完成\n',
    },
    {
      id: 'c',
      revision: '1',
      title: 'C',
      path: 'w/c.mdx',
      workspaceId: 'w',
      deletedAt: '2026-01-01',
      markdown: '[A](page:a)\n\n- [ ] 垃圾桶\n',
    },
  ];
  const list = vi.fn(async () => pages.map((page) => ({ ...page })));
  const index = createPageIndex({ list });
  expect((await index.tasks()).map((task) => task.text)).toEqual([
    '先做',
    '晚點',
  ]);
  expect(
    (await index.tasks({ includeDone: true })).map((task) => task.text)
  ).toEqual(['先做', '晚點', '完成']);
  expect(await index.tasks({ workspaceId: 'x' })).toEqual([]);
  expect(await index.linksTo('a')).toEqual(['b']);
  expect((await index.page('a'))?.dates).toEqual(['2026-11-08']);
  expect(await index.page('missing')).toBeNull();

  const facts = (await index.entries())[0];
  pages[1] = { ...pages[1], revision: '2', markdown: 'no links\n' };
  const next = await index.entries();
  expect(next[0].tasks).toBe(facts.tasks);
  expect(await index.linksTo('a')).toEqual([]);
});
