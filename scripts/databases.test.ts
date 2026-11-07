import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { createDatabases } from './databases.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'db-'));
  roots.push(root);
  const store = createContentStore(root);
  let count = 0;
  const save = (payload: Record<string, unknown>) =>
    store.save(
      payload.path ? payload : { ...payload, path: `page-${++count}.mdx` }
    );
  return { root, store, db: createDatabases({ store, save }) };
}

test('create a database, add rows and set cells as MDX frontmatter', async () => {
  const { root, db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: '讀書清單' });
  const row = await db.addRow(page.id, {
    title: 'DDIA',
    values: { 狀態: '進行中', 日期: '2026-11-07', bogus: 'x' },
  });
  let data = await db.get(page.id);
  expect(data.schema.properties.map((p) => p.name)).toEqual([
    '狀態',
    '標籤',
    '日期',
  ]);
  expect(data.rows).toEqual([
    expect.objectContaining({
      title: 'DDIA',
      values: { 狀態: '進行中', 標籤: null, 日期: '2026-11-07' },
    }),
  ]);
  // A new tag becomes an option; clearing a value removes its key.
  await db.setCell({
    path: row.path,
    revision: row.revision,
    property: '標籤',
    value: ['技術'],
  });
  data = await db.get(page.id);
  await db.setCell({
    path: row.path,
    revision: data.rows[0].revision,
    property: '狀態',
    value: '',
  });
  data = await db.get(page.id);
  expect(data.schema.properties[1].options).toEqual(['技術']);
  expect(data.rows[0].values).toEqual({
    狀態: null,
    標籤: ['技術'],
    日期: '2026-11-07',
  });
  const raw = await readFile(path.join(root, row.path), 'utf8');
  expect(raw).toMatch(
    /properties:\n {2}日期: '2026-11-07'\n {2}標籤:\n {4}- 技術\n/
  );
  expect(raw).not.toMatch(/狀態/);
  // The title column edits the page title.
  await db.setCell({
    path: row.path,
    revision: data.rows[0].revision,
    property: '名稱',
    value: 'Designing Data',
  });
  expect((await db.get(page.id)).rows[0].title).toBe('Designing Data');
  await expect(
    db.setCell({
      path: row.path,
      revision: 'stale',
      property: '日期',
      value: '2026-11-08',
    })
  ).rejects.toMatchObject({ status: 409 });
});

test('rename and delete rewrite every row and the views', async () => {
  const { db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: 'DB' });
  await db.addRow(page.id, {
    title: 'one',
    values: { 狀態: '完成', 日期: '2026-01-01' },
  });
  await db.addRow(page.id, { title: 'two', values: { 狀態: '未開始' } });
  await db.changeSchema(page.id, {
    type: 'views',
    views: [
      {
        name: '看板',
        type: 'board',
        groupBy: '狀態',
        sort: [{ property: '狀態', direction: 'asc' }],
      },
    ],
  });
  await db.changeSchema(page.id, { type: 'rename', from: '狀態', to: '進度' });
  let data = await db.get(page.id);
  expect(data.rows.map((r) => r.values.進度).sort()).toEqual([
    '完成',
    '未開始',
  ]);
  expect(data.schema.views[0]).toMatchObject({
    groupBy: '進度',
    sort: [{ property: '進度' }],
  });
  await db.changeSchema(page.id, { type: 'delete', name: '進度' });
  data = await db.get(page.id);
  expect(data.schema.properties.map((p) => p.name)).toEqual(['標籤', '日期']);
  expect(data.schema.views[0].groupBy).toBeUndefined();
  expect(data.rows.find((r) => r.title === 'one')?.values).toEqual({
    標籤: null,
    日期: '2026-01-01',
  });
  await expect(
    db.changeSchema(page.id, {
      type: 'add',
      property: { name: '日期', type: 'text' },
    })
  ).rejects.toMatchObject({ status: 400 });
  await db.changeSchema(page.id, {
    type: 'add',
    property: { name: '評分', type: 'number' },
  });
  await db.changeSchema(page.id, {
    type: 'update',
    name: '評分',
    propertyType: 'select',
    options: ['好', '壞'],
  });
  expect((await db.get(page.id)).schema.properties.at(-1)).toEqual({
    name: '評分',
    type: 'select',
    options: ['好', '壞'],
  });
  await expect(db.get('missing')).rejects.toMatchObject({ status: 404 });
});
