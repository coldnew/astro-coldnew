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

test('two-way relations stay in sync and rollups are computed on read', async () => {
  const { db, store } = await setup();
  const projects = await db.create({ workspaceId: 'personal', title: '專案' });
  const tasks = await db.create({ workspaceId: 'personal', title: '任務' });
  await db.changeSchema(projects.id, {
    type: 'add',
    property: { name: '預算', type: 'number' },
  });
  const web = await db.addRow(projects.id, {
    title: '網站',
    values: { 預算: 100 },
  });
  const app = await db.addRow(projects.id, {
    title: 'App',
    values: { 預算: 50 },
  });
  await db.changeSchema(tasks.id, {
    type: 'add',
    property: {
      name: '所屬專案',
      type: 'relation',
      database: projects.id,
      twoWay: true,
    },
  });
  // The project database got a property linking back, named after the task database.
  let projectData = await db.get(projects.id);
  expect(projectData.schema.properties.at(-1)).toEqual({
    name: '任務',
    type: 'relation',
    database: tasks.id,
    reverse: '所屬專案',
  });
  const task = await db.addRow(tasks.id, { title: '設計' });
  await db.setCell({
    path: task.path,
    revision: task.revision,
    property: '所屬專案',
    value: [web.id, app.id, 'unknown'],
  });
  projectData = await db.get(projects.id);
  expect(projectData.rows.find((r) => r.title === '網站')?.values.任務).toEqual(
    [task.id]
  );
  expect(projectData.rows.find((r) => r.title === 'App')?.values.任務).toEqual([
    task.id,
  ]);
  // Rollups over the relation.
  await db.changeSchema(tasks.id, {
    type: 'add',
    property: {
      name: '總預算',
      type: 'rollup',
      relation: '所屬專案',
      target: '預算',
      fn: 'sum',
    },
  });
  await db.changeSchema(tasks.id, {
    type: 'add',
    property: {
      name: '專案名稱',
      type: 'rollup',
      relation: '所屬專案',
      target: '名稱',
      fn: 'show',
    },
  });
  let taskData = await db.get(tasks.id);
  expect(taskData.rows[0].values).toMatchObject({
    所屬專案: [web.id, app.id],
    總預算: 150,
    專案名稱: ['網站', 'App'],
  });
  expect(taskData.related[projects.id].map((r) => r.title).sort()).toEqual([
    'App',
    '網站',
  ]);
  await expect(
    db.setCell({
      path: task.path,
      revision: taskData.rows[0].revision,
      property: '總預算',
      value: 1,
    })
  ).rejects.toMatchObject({ status: 400 });
  // Unlinking removes the back link; renaming keeps the pair and rollups pointing right.
  await db.setCell({
    path: task.path,
    revision: taskData.rows[0].revision,
    property: '所屬專案',
    value: [web.id],
  });
  projectData = await db.get(projects.id);
  expect(
    projectData.rows.find((r) => r.title === 'App')?.values.任務
  ).toBeNull();
  await db.changeSchema(tasks.id, {
    type: 'rename',
    from: '所屬專案',
    to: '專案',
  });
  taskData = await db.get(tasks.id);
  expect(
    taskData.schema.properties.find((p) => p.name === '總預算')?.relation
  ).toBe('專案');
  expect(taskData.rows[0].values.總預算).toBe(100);
  expect(
    (await db.get(projects.id)).schema.properties.find((p) => p.name === '任務')
      ?.reverse
  ).toBe('專案');
  void store;
});

test('new rows start from defaults and the row template', async () => {
  const { db, store } = await setup();
  const template = await store.save({
    path: 'tpl.mdx',
    frontmatter: { title: '會議範本', workspaceId: 'personal', template: true },
    markdown: '## 議程\n\n- [ ] \n',
  });
  const page = await db.create({ workspaceId: 'personal', title: '會議' });
  await db.changeSchema(page.id, {
    type: 'settings',
    defaults: { 狀態: '未開始', 不存在: 1 },
    rowTemplate: template.id,
  });
  const row = await db.addRow(page.id, {
    title: '週會',
    values: { 日期: '2026-11-09' },
  });
  expect(row.frontmatter.properties).toEqual({
    狀態: '未開始',
    日期: '2026-11-09',
  });
  expect(row.markdown).toBe('## 議程\n\n- [ ] \n');
  const overridden = await db.addRow(page.id, { values: { 狀態: '完成' } });
  expect(overridden.frontmatter.properties).toEqual({ 狀態: '完成' });
  await db.changeSchema(page.id, { type: 'settings' });
  expect((await db.get(page.id)).schema).not.toHaveProperty('defaults');
});

test('formulas are computed on read, can use rollups, and report errors per row', async () => {
  const { db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: '訂單' });
  await db.changeSchema(page.id, {
    type: 'add',
    property: { name: '價格', type: 'number' },
  });
  await db.changeSchema(page.id, {
    type: 'add',
    property: { name: '數量', type: 'number' },
  });
  await db.changeSchema(page.id, {
    type: 'add',
    property: {
      name: '小計',
      type: 'formula',
      expression: 'prop("價格") * prop("數量")',
    },
  });
  await db.changeSchema(page.id, {
    type: 'add',
    property: {
      name: '說明',
      type: 'formula',
      expression: 'concat(prop("名稱"), "：", prop("小計"))',
    },
  });
  await db.changeSchema(page.id, {
    type: 'add',
    property: {
      name: '單價',
      type: 'formula',
      expression: 'prop("價格") / prop("數量")',
    },
  });
  const row = await db.addRow(page.id, {
    title: '咖啡',
    values: { 價格: 120, 數量: 3 },
  });
  await db.addRow(page.id, { title: '贈品', values: { 價格: 10, 數量: 0 } });
  const data = await db.get(page.id);
  const coffee = data.rows.find((r) => r.title === '咖啡');
  const gift = data.rows.find((r) => r.title === '贈品');
  expect(coffee?.values).toMatchObject({
    小計: 360,
    說明: '咖啡：360',
    單價: 40,
  });
  expect(coffee).not.toHaveProperty('errors');
  expect(gift?.values.單價).toBeNull();
  expect(gift?.errors).toEqual({ 單價: '不能除以 0' });
  await expect(
    db.changeSchema(page.id, {
      type: 'add',
      property: { name: '壞', type: 'formula', expression: '1 +' },
    })
  ).rejects.toMatchObject({
    status: 400,
    message: '公式錯誤：第 4 個字元：公式在這裡意外結束',
  });
  await db.changeSchema(page.id, {
    type: 'update',
    name: '小計',
    expression: 'prop("價格") * prop("數量") * 2',
  });
  expect(
    (await db.get(page.id)).rows.find((r) => r.title === '咖啡')?.values.小計
  ).toBe(720);
  await expect(
    db.setCell({
      path: row.path,
      revision: row.revision,
      property: '小計',
      value: 1,
    })
  ).rejects.toMatchObject({ status: 400 });
});
