import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { createDailyNotes } from './daily-notes.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'daily-'));
  roots.push(root);
  const store = createContentStore(root);
  let count = 0;
  const save = (payload: {
    frontmatter: Record<string, unknown>;
    markdown: string;
  }) => store.save({ ...payload, path: `page-${++count}.mdx` });
  return { store, daily: createDailyNotes({ store, save }) };
}

test('a day is created once under one root page, from the daily template', async () => {
  const { store, daily } = await setup();
  await store.save({
    path: 'template.mdx',
    frontmatter: {
      title: '日記範本',
      workspaceId: 'personal',
      template: true,
      dailyTemplate: true,
      icon: '🌤',
    },
    markdown: '## <TemplateValue name="weekday" />\n\n- [ ] 今天要做\n',
  });
  const [first, again] = await Promise.all([
    daily.open('personal', '2026-11-07'),
    daily.open('personal', '2026-11-07'),
  ]);
  expect(first.created).toBe(true);
  expect(again.page.id).toBe(first.page.id);
  expect(first.page.frontmatter).toMatchObject({
    title: '2026-11-07',
    daily: '2026-11-07',
    icon: '🌤',
    published: false,
  });
  expect(first.page.markdown).toBe('## 週六\n\n- [ ] 今天要做\n');
  const second = await daily.open('personal', '2026-11-08');
  expect(second.page.frontmatter.parentId).toBe(
    first.page.frontmatter.parentId
  );
  const roots = (await store.list()).filter(
    (page) => page.frontmatter.dailyRoot
  );
  expect(roots).toHaveLength(1);
  expect(roots[0].title).toBe('每日筆記');
  expect((await daily.open('personal', '2026-11-07')).created).toBe(false);
  expect(await daily.month('personal', '2026-11')).toEqual([
    expect.objectContaining({ day: '2026-11-07' }),
    expect.objectContaining({ day: '2026-11-08' }),
  ]);
  expect(await daily.month('personal', '2026-12')).toEqual([]);
});

test('workspaces are separate and bad input is rejected', async () => {
  const { daily } = await setup();
  const a = await daily.open('personal', '2026-11-07');
  const b = await daily.open('blog', '2026-11-07');
  expect(a.page.id).not.toBe(b.page.id);
  expect(a.page.markdown).toBe('');
  await expect(daily.open('personal', '2026-02-30')).rejects.toMatchObject({
    status: 400,
  });
  await expect(daily.month('personal', '2026-1')).rejects.toMatchObject({
    status: 400,
  });
});
