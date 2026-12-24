import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { BLANK_ROW } from '../../src/lib/database-model.ts';
import { createContentStore } from './content-store.mjs';
import {
  createLargeDatabase,
  DATABASE_GET_TARGET_MS,
  LARGE_DATABASE_ROWS,
  sampleDatabaseGet,
} from './database-perf-fixture.mjs';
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
  return {
    root,
    store,
    db: createDatabases({
      store,
      save,
      saveMany: (payloads: Record<string, unknown>[]) =>
        store.createMany(
          payloads.map((payload) => ({
            ...payload,
            path: `page-${++count}.mdx`,
          }))
        ),
    }),
  };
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

test('a rollup whose relation was deleted reads as empty', async () => {
  const { db } = await setup();
  const projects = await db.create({ workspaceId: 'personal', title: '專案' });
  const tasks = await db.create({ workspaceId: 'personal', title: '任務' });
  const web = await db.addRow(projects.id, { title: '網站' });
  await db.changeSchema(tasks.id, {
    type: 'add',
    property: { name: '所屬專案', type: 'relation', database: projects.id },
  });
  for (const [name, fn] of [
    ['數量', 'count'],
    ['專案名', 'show'],
    ['合計', 'sum'],
  ])
    await db.changeSchema(tasks.id, {
      type: 'add',
      property: { name, type: 'rollup', relation: '所屬專案', fn },
    });
  const task = await db.addRow(tasks.id, {
    title: '設計',
    values: { 所屬專案: [web.id] },
  });
  expect((await db.get(tasks.id)).rows[0].values).toMatchObject({
    數量: 1,
    專案名: ['網站'],
  });
  await db.changeSchema(tasks.id, { type: 'delete', name: '所屬專案' });
  // A property that later takes the old name is not a relation.
  await db.changeSchema(tasks.id, {
    type: 'add',
    property: { name: '所屬專案', type: 'multi_select' },
  });
  const row = (await db.get(tasks.id)).rows[0];
  await db.setCell({
    path: task.path,
    revision: row.revision,
    property: '所屬專案',
    value: ['甲', '乙'],
  });
  expect((await db.get(tasks.id)).rows[0].values).toMatchObject({
    數量: null,
    專案名: null,
    合計: null,
  });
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

test('new rows can use multi-templates with dynamic title, default values and specific templateId', async () => {
  const { db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: '專案任務' });
  await db.changeSchema(page.id, {
    type: 'settings',
    templates: [
      {
        id: 'bug-tpl',
        name: '🐛 Bug 回報',
        icon: '🐛',
        templateTitle: '[Bug] {date} -',
        isDefault: true,
        properties: { 狀態: '進行中' },
        markdown: '## 錯誤行為\n\n- 重現步驟\n',
      },
      {
        id: 'feat-tpl',
        name: '✨ 功能需求',
        icon: '✨',
        templateTitle: '[Feature] {date} -',
        properties: { 狀態: '未開始' },
        markdown: '## 需求規格\n\n- 使用情境\n',
      },
    ],
  });

  // 1. Without templateId -> uses isDefault (bug-tpl)
  const defaultRow = await db.addRow(page.id, { values: {} });
  expect(defaultRow.frontmatter.title).toMatch(/^\[Bug\] \d{4}-\d{2}-\d{2} -$/);
  expect(defaultRow.frontmatter.properties?.狀態).toBe('進行中');
  expect(defaultRow.markdown).toBe('## 錯誤行為\n\n- 重現步驟\n');

  // 2. With specific templateId -> uses feat-tpl
  const featRow = await db.addRow(page.id, {
    templateId: 'feat-tpl',
    title: '支援多範本',
  });
  expect(featRow.frontmatter.title).toBe('支援多範本');
  expect(featRow.frontmatter.properties?.狀態).toBe('未開始');
  expect(featRow.markdown).toBe('## 需求規格\n\n- 使用情境\n');

  // 3. The menu's "blank row" skips every template but keeps the defaults.
  await db.changeSchema(page.id, {
    type: 'settings',
    defaults: { 狀態: '待辦' },
  });
  const blankRow = await db.addRow(page.id, { templateId: BLANK_ROW });
  expect(blankRow.frontmatter.title).toBe('未命名');
  expect(blankRow.frontmatter.properties?.狀態).toBe('待辦');
  expect(blankRow.markdown).toBe('');

  // 4. A template deleted elsewhere (stale menu) is refused, not blank.
  await expect(db.addRow(page.id, { templateId: 'gone-tpl' })).rejects.toThrow(
    '找不到這個列範本'
  );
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

test('CSV export of a view and import with new and matched columns', async () => {
  const { db } = await setup();
  const projects = await db.create({ workspaceId: 'personal', title: '專案' });
  const alpha = await db.addRow(projects.id, { title: 'Alpha' });
  const page = await db.create({ workspaceId: 'personal', title: '任務' });
  await db.changeSchema(page.id, {
    type: 'add',
    property: { name: '專案', type: 'relation', database: projects.id },
  });
  await db.changeSchema(page.id, {
    type: 'add',
    property: { name: '倍數', type: 'formula', expression: 'prop("分數") * 2' },
  });
  const result = await db.importCsv(
    page.id,
    [
      '分數,Name,狀態,完成,專案,倍數,備註',
      '3,"寫, 文件",進行中,Yes,Alpha,99,\'=1+1',
      '-1,測試,新狀態,No,Missing,,',
      ',,,,,,',
    ].join('\n')
  );
  expect(result).toEqual({
    added: 2,
    created: ['分數', '完成', '備註'],
    skipped: ['倍數'],
  });
  const data = await db.get(page.id);
  const types = Object.fromEntries(
    data.schema.properties.map((p) => [p.name, p.type])
  );
  expect(types).toMatchObject({
    分數: 'number',
    完成: 'checkbox',
    備註: 'text',
  });
  expect(
    data.schema.properties.find((p) => p.name === '狀態')?.options
  ).toContain('新狀態');
  const byTitle = Object.fromEntries(data.rows.map((r) => [r.title, r.values]));
  expect(byTitle['寫, 文件']).toMatchObject({
    分數: 3,
    完成: true,
    專案: [alpha.id],
    倍數: 6,
    備註: '=1+1',
  });
  expect(byTitle.測試).toMatchObject({ 分數: -1, 完成: null, 專案: null });

  await db.changeSchema(page.id, {
    type: 'views',
    views: [
      {
        name: '高分',
        type: 'table',
        filter: [{ property: '分數', op: 'after', value: '0' }],
        hidden: ['備註'],
      },
    ],
  });
  const { title, csv } = await db.exportCsv(page.id, '高分');
  expect(title).toBe('任務');
  expect(csv.split('\r\n')).toEqual([
    '﻿名稱,狀態,標籤,日期,專案,倍數,分數,完成',
    '"寫, 文件",進行中,,,Alpha,6,3,Yes',
    '',
  ]);
  await expect(db.importCsv(page.id, '')).rejects.toThrow('CSV 沒有標題列');
});

// The 100 ms product target is measured alone by `npm run perf:database`
// (QA02). Here the suite runs in parallel workers, so only a coarse guard
// catches algorithmic regressions without failing on CPU contention.
test('5,000 rows: database lists every row with a coarse speed guard', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'db-'));
  roots.push(root);
  const { db, pageId, added } = await createLargeDatabase({ root });
  expect(added).toBe(LARGE_DATABASE_ROWS);
  await db.get(pageId);
  const times = await sampleDatabaseGet(db, pageId, 3, LARGE_DATABASE_ROWS);
  const rows = (await db.get(pageId)).rows;
  expect(new Set(rows.map((r) => r.title)).size).toBe(LARGE_DATABASE_ROWS);
  expect(rows.find((r) => r.title === '列 4999')?.values).toMatchObject({
    數字: 4999,
    狀態: '進行中',
  });
  expect(Math.min(...times)).toBeLessThan(DATABASE_GET_TARGET_MS * 10);
}, 120_000);

test('rename preflights unknown destination keys before changing any row', async () => {
  const { root, store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Preserve unknown',
  });
  const first = await db.addRow(page.id, {
    title: 'first',
    values: { 狀態: '完成' },
  });
  const second = await db.addRow(page.id, {
    title: 'second',
    values: { 狀態: '未開始' },
  });
  await store.save({
    path: second.path,
    revision: second.revision,
    frontmatter: { properties: { 狀態: '未開始', 新欄位: { opaque: true } } },
  });
  const before = await Promise.all(
    [page, first, second].map((item) =>
      readFile(path.join(root, item.path), 'utf8')
    )
  );
  await expect(
    db.changeSchema(page.id, { type: 'rename', from: '狀態', to: '新欄位' })
  ).rejects.toMatchObject({ status: 409 });
  expect(
    await Promise.all(
      [page, first, second].map((item) =>
        readFile(path.join(root, item.path), 'utf8')
      )
    )
  ).toEqual(before);
});

test('rename reports confirmed rows on failure and rejects guessing a retry over the resulting unknown key', async () => {
  const { store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Partial rename',
  });
  const first = await db.addRow(page.id, {
    title: 'first',
    values: { 狀態: '完成' },
  });
  const second = await db.addRow(page.id, {
    title: 'second',
    values: { 狀態: '未開始' },
  });
  const failing = createDatabases({
    store,
    save: async (payload) => {
      if (payload.path === second.path)
        throw new Error('Injected disk failure');
      return store.save(payload);
    },
  });
  await expect(
    failing.changeSchema(page.id, { type: 'rename', from: '狀態', to: '進度' })
  ).rejects.toMatchObject({
    code: 'DATABASE_SCHEMA_PARTIAL',
    message: expect.stringContaining('已確認 1 列'),
  });
  expect((await store.read(first.path)).frontmatter.properties).toMatchObject({
    進度: '完成',
  });
  expect((await store.read(second.path)).frontmatter.properties).toMatchObject({
    狀態: '未開始',
  });
  expect((await store.read(page.path)).revision).toBe(page.revision);
  const restarted = createDatabases({
    store,
    save: (payload) => store.save(payload),
  });
  await expect(
    restarted.changeSchema(page.id, {
      type: 'rename',
      from: '狀態',
      to: '進度',
    })
  ).rejects.toMatchObject({ status: 409 });
  expect((await store.read(first.path)).frontmatter.properties).toMatchObject({
    進度: '完成',
  });
});

test('rename cannot overwrite a newer database schema after row writes', async () => {
  const { store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Concurrent schema',
  });
  const row = await db.addRow(page.id, {
    title: 'row',
    values: { 狀態: '完成' },
  });
  let externalRevision = '';
  const racing = createDatabases({
    store,
    save: async (payload) => {
      const result = await store.save(payload);
      if (payload.path === row.path) {
        const external = await store.save({
          path: page.path,
          revision: page.revision,
          frontmatter: {
            database: {
              ...page.frontmatter.database,
              properties: [
                ...page.frontmatter.database.properties,
                { name: 'External', type: 'text' },
              ],
            },
          },
        });
        externalRevision = external.revision;
      }
      return result;
    },
  });
  await expect(
    racing.changeSchema(page.id, { type: 'rename', from: '狀態', to: '進度' })
  ).rejects.toMatchObject({ status: 409, code: 'DATABASE_SCHEMA_PARTIAL' });
  const current = await store.read(page.path);
  expect(current.revision).toBe(externalRevision);
  expect(
    current.frontmatter.database.properties.some(
      (property) => property.name === 'External'
    )
  ).toBe(true);
});

test('rename preserves the default for new rows under its new property name', async () => {
  const { db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: 'Defaults' });
  await db.changeSchema(page.id, {
    type: 'settings',
    defaults: { 狀態: '完成' },
  });
  await db.changeSchema(page.id, { type: 'rename', from: '狀態', to: '進度' });
  expect((await db.get(page.id)).schema.defaults).toEqual({ 進度: '完成' });
  const row = await db.addRow(page.id, { title: 'new' });
  expect(row.frontmatter.properties).toEqual({ 進度: '完成' });
});

test('rename preserves opaque row property formats and rejects the whole change before writes', async () => {
  const { root, store, db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: 'Opaque' });
  const first = await db.addRow(page.id, {
    title: 'valid',
    values: { 狀態: '完成' },
  });
  const row = await db.addRow(page.id, { title: 'opaque' });
  await store.save({
    path: row.path,
    revision: row.revision,
    frontmatter: { properties: ['future format'] },
  });
  const raw = await readFile(path.join(root, row.path), 'utf8');
  await expect(
    db.changeSchema(page.id, { type: 'rename', from: '狀態', to: '進度' })
  ).rejects.toMatchObject({ status: 409 });
  expect((await store.read(first.path)).revision).toBe(first.revision);
  expect(await readFile(path.join(root, row.path), 'utf8')).toBe(raw);
});

test('rename never claims rollback when a failing save already wrote the current row', async () => {
  const { store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Lost row ack',
  });
  const row = await db.addRow(page.id, {
    title: 'row',
    values: { 狀態: '完成' },
  });
  const uncertain = createDatabases({
    store,
    save: async (payload) => {
      const result = await store.save(payload);
      if (payload.path === row.path) throw new Error('Lost row confirmation');
      return result;
    },
  });
  await expect(
    uncertain.changeSchema(page.id, {
      type: 'rename',
      from: '狀態',
      to: '進度',
    })
  ).rejects.toMatchObject({
    code: 'DATABASE_SCHEMA_PARTIAL',
    message: expect.stringContaining('該次寫入也可能已落盤'),
  });
  expect((await store.read(row.path)).frontmatter.properties).toEqual({
    進度: '完成',
  });
  expect((await store.read(page.path)).revision).toBe(page.revision);
});

async function relationFixture() {
  const fixture = await setup();
  const projects = await fixture.db.create({
    workspaceId: 'personal',
    title: 'Projects',
  });
  const tasks = await fixture.db.create({
    workspaceId: 'personal',
    title: 'Tasks',
  });
  await fixture.db.changeSchema(tasks.id, {
    type: 'add',
    property: {
      name: 'Projects',
      type: 'relation',
      database: projects.id,
      twoWay: true,
    },
  });
  const one = await fixture.db.addRow(projects.id, { title: 'one' });
  const two = await fixture.db.addRow(projects.id, { title: 'two' });
  const task = await fixture.db.addRow(tasks.id, { title: 'task' });
  return { ...fixture, projects, tasks, one, two, task };
}

for (const remove of [false, true]) {
  test(`explicit same-value reconciliation repairs ${remove ? 'removal' : 'addition'} after a reverse write fails and the service is reconstructed`, async () => {
    const { store, db, one, two, task } = await relationFixture();
    if (remove)
      await db.setCell({
        path: task.path,
        revision: task.revision,
        property: 'Projects',
        value: [one.id, two.id],
      });
    const current = await store.read(task.path);
    const failing = createDatabases({
      store,
      save: async (payload) => {
        if (payload.path === two.path) throw new Error('Reverse disk failure');
        return store.save(payload);
      },
    });
    const value = remove ? null : [one.id, two.id];
    await expect(
      failing.setCell({
        path: task.path,
        revision: current.revision,
        property: 'Projects',
        value,
      })
    ).rejects.toMatchObject({ code: 'DATABASE_RELATION_PARTIAL' });
    const forward = await store.read(task.path);
    expect(forward.frontmatter.properties?.Projects ?? null).toEqual(value);
    const restarted = createDatabases({
      store,
      save: (payload) => store.save(payload),
    });
    await restarted.setCell({
      path: task.path,
      revision: forward.revision,
      property: 'Projects',
      value,
    });
    for (const target of [one, two])
      expect(
        (await store.read(target.path)).frontmatter.properties?.Tasks ?? null
      ).toEqual(remove ? null : [task.id]);
    expect((await store.read(task.path)).revision).toBe(forward.revision);
  });
}

test('relation updates preflight the reverse schema and opaque reverse values before writing the source', async () => {
  const { store, db, projects, one, task } = await relationFixture();
  const partner = await store.read(projects.path);
  await store.save({
    path: partner.path,
    revision: partner.revision,
    frontmatter: {
      database: {
        ...partner.frontmatter.database,
        properties: partner.frontmatter.database.properties.filter(
          (property) => property.name !== 'Tasks'
        ),
      },
    },
  });
  await expect(
    db.setCell({
      path: task.path,
      revision: task.revision,
      property: 'Projects',
      value: [one.id],
    })
  ).rejects.toMatchObject({ status: 409 });
  expect((await store.read(task.path)).revision).toBe(task.revision);
});

test('relation reconciliation preserves other inverse links and refuses unsupported inverse values', async () => {
  const { store, db, one, task } = await relationFixture();
  const opaque = await store.save({
    path: one.path,
    revision: one.revision,
    frontmatter: { properties: { Tasks: { future: true } } },
  });
  await expect(
    db.setCell({
      path: task.path,
      revision: task.revision,
      property: 'Projects',
      value: [one.id],
    })
  ).rejects.toMatchObject({ status: 409 });
  expect((await store.read(task.path)).revision).toBe(task.revision);
  expect((await store.read(one.path)).revision).toBe(opaque.revision);
  await store.save({
    path: one.path,
    revision: opaque.revision,
    frontmatter: {
      properties: { Tasks: ['other-link'], custom: { keep: null } },
    },
  });
  await db.setCell({
    path: task.path,
    revision: task.revision,
    property: 'Projects',
    value: [one.id],
  });
  expect((await store.read(one.path)).frontmatter.properties).toEqual({
    Tasks: ['other-link', task.id],
    custom: { keep: null },
  });
});

test('a source changed after its forward save prevents applying stale reverse updates', async () => {
  const { store, one, task } = await relationFixture();
  let latestRevision = '';
  const racing = createDatabases({
    store,
    save: async (payload) => {
      const saved = await store.save(payload);
      if (payload.path === task.path) {
        const latest = await store.save({
          path: task.path,
          revision: saved.revision,
          frontmatter: { properties: null },
          markdown: 'New source edit must survive.',
        });
        latestRevision = latest.revision;
      }
      return saved;
    },
  });
  await expect(
    racing.setCell({
      path: task.path,
      revision: task.revision,
      property: 'Projects',
      value: [one.id],
    })
  ).rejects.toMatchObject({ status: 409, code: 'DATABASE_RELATION_PARTIAL' });
  expect((await store.read(task.path)).revision).toBe(latestRevision);
  expect((await store.read(task.path)).markdown).toBe(
    'New source edit must survive.'
  );
  expect(
    (await store.read(one.path)).frontmatter.properties?.Tasks
  ).toBeUndefined();
});

test('delete reports partial rows and explicit fresh retry preserves already completed rows', async () => {
  const { store, db } = await setup();
  const page = await db.create({ workspaceId: 'personal', title: 'Delete' });
  const first = await db.addRow(page.id, {
    title: 'first',
    values: { 狀態: '完成' },
  });
  const second = await db.addRow(page.id, {
    title: 'second',
    values: { 狀態: '未開始' },
  });
  const failing = createDatabases({
    store,
    save: async (payload) => {
      if (payload.path === second.path) throw new Error('Disk full');
      return store.save(payload);
    },
  });
  await expect(
    failing.changeSchema(page.id, { type: 'delete', name: '狀態' })
  ).rejects.toMatchObject({
    code: 'DATABASE_SCHEMA_PARTIAL',
    message: expect.stringContaining('已確認 1 列'),
  });
  const completed = await store.read(first.path);
  expect(completed.frontmatter.properties?.狀態).toBeUndefined();
  expect((await store.read(second.path)).frontmatter.properties.狀態).toBe(
    '未開始'
  );
  expect((await store.read(page.path)).revision).toBe(page.revision);
  const external = await store.save({
    path: completed.path,
    revision: completed.revision,
    markdown: '保留新正文🙂',
    frontmatter: { custom: { future: null } },
  });
  const restarted = createDatabases({
    store,
    save: (payload) => store.save(payload),
  });
  await restarted.changeSchema(page.id, { type: 'delete', name: '狀態' });
  expect((await store.read(first.path)).revision).toBe(external.revision);
  expect(
    (await store.read(second.path)).frontmatter.properties?.狀態
  ).toBeUndefined();
  expect(
    (await db.get(page.id)).schema.properties.some((p) => p.name === '狀態')
  ).toBe(false);
});

test('delete cannot replace an external schema edit after row writes', async () => {
  const { store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Delete race',
  });
  const row = await db.addRow(page.id, {
    title: 'row',
    values: { 狀態: '完成' },
  });
  let externalRevision = '';
  const racing = createDatabases({
    store,
    save: async (payload) => {
      const saved = await store.save(payload);
      if (payload.path === row.path) {
        const external = await store.save({
          path: page.path,
          revision: page.revision,
          frontmatter: {
            database: {
              ...page.frontmatter.database,
              properties: [
                ...page.frontmatter.database.properties,
                { name: 'External', type: 'text' },
              ],
            },
          },
        });
        externalRevision = external.revision;
      }
      return saved;
    },
  });
  await expect(
    racing.changeSchema(page.id, { type: 'delete', name: '狀態' })
  ).rejects.toMatchObject({ status: 409, code: 'DATABASE_SCHEMA_PARTIAL' });
  const current = await store.read(page.path);
  expect(current.revision).toBe(externalRevision);
  expect(
    current.frontmatter.database.properties.some((p) => p.name === 'External')
  ).toBe(true);
});

test('delete preflights opaque properties across all rows before writing', async () => {
  const { root, store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Opaque delete',
  });
  const first = await db.addRow(page.id, {
    title: 'first',
    values: { 狀態: '完成' },
  });
  const opaque = await db.addRow(page.id, { title: 'opaque' });
  await store.save({
    path: opaque.path,
    revision: opaque.revision,
    frontmatter: { properties: ['unsupported'] },
  });
  const raw = await readFile(path.join(root, opaque.path), 'utf8');
  await expect(
    db.changeSchema(page.id, { type: 'delete', name: '狀態' })
  ).rejects.toMatchObject({ status: 409 });
  expect((await store.read(first.path)).revision).toBe(first.revision);
  expect((await store.read(page.path)).revision).toBe(page.revision);
  expect(await readFile(path.join(root, opaque.path), 'utf8')).toBe(raw);
});

test('delete removes its default and detaches a two-way partner while preserving its rows', async () => {
  const { store, db, projects, tasks, one, task } = await relationFixture();
  await db.changeSchema(tasks.id, {
    type: 'settings',
    defaults: { Projects: [one.id], 狀態: '完成' },
  });
  await db.setCell({
    path: task.path,
    revision: task.revision,
    property: 'Projects',
    value: [one.id],
  });
  const inverse = await store.read(one.path);
  await db.changeSchema(tasks.id, { type: 'delete', name: 'Projects' });
  const data = await db.get(tasks.id);
  expect(data.schema.defaults).toEqual({ 狀態: '完成' });
  expect((await store.read(tasks.path)).frontmatter.database.defaults).toEqual({
    狀態: '完成',
  });
  expect(data.schema.properties.some((p) => p.name === 'Projects')).toBe(false);
  const back = (await db.get(projects.id)).schema.properties.find(
    (p) => p.name === 'Tasks'
  );
  expect(back).toEqual({ name: 'Tasks', type: 'relation', database: tasks.id });
  expect((await store.read(one.path)).revision).toBe(inverse.revision);
  expect((await store.read(one.path)).frontmatter.properties.Tasks).toEqual([
    task.id,
  ]);
  await db.setCell({
    path: one.path,
    revision: inverse.revision,
    property: 'Tasks',
    value: [],
  });
  expect(
    (await store.read(one.path)).frontmatter.properties?.Tasks
  ).toBeUndefined();
});

test('delete refuses a mismatched reverse definition before deleting any value', async () => {
  const { store, db, projects, tasks, task, one } = await relationFixture();
  await db.setCell({
    path: task.path,
    revision: task.revision,
    property: 'Projects',
    value: [one.id],
  });
  const source = await store.read(task.path);
  const partner = await store.read(projects.path);
  await store.save({
    path: partner.path,
    revision: partner.revision,
    frontmatter: {
      database: {
        ...partner.frontmatter.database,
        properties: partner.frontmatter.database.properties.filter(
          (p) => p.name !== 'Tasks'
        ),
      },
    },
  });
  await expect(
    db.changeSchema(tasks.id, { type: 'delete', name: 'Projects' })
  ).rejects.toMatchObject({ status: 409 });
  expect((await store.read(task.path)).revision).toBe(source.revision);
});

test('delete reports a lost schema confirmation without claiming rollback', async () => {
  const { store, db } = await setup();
  const page = await db.create({
    workspaceId: 'personal',
    title: 'Lost confirmation',
  });
  const row = await db.addRow(page.id, {
    title: 'row',
    values: { 狀態: '完成' },
  });
  const uncertain = createDatabases({
    store,
    save: async (payload) => {
      const saved = await store.save(payload);
      if (payload.path === page.path)
        throw new Error('Lost schema confirmation');
      return saved;
    },
  });
  await expect(
    uncertain.changeSchema(page.id, { type: 'delete', name: '狀態' })
  ).rejects.toMatchObject({
    code: 'DATABASE_SCHEMA_PARTIAL',
    message: expect.stringContaining('該次寫入也可能已落盤'),
  });
  expect(
    (await store.read(row.path)).frontmatter.properties?.狀態
  ).toBeUndefined();
  expect(
    (await db.get(page.id)).schema.properties.some((p) => p.name === '狀態')
  ).toBe(false);
});

test('editing a relation preserves existing unresolved IDs but never introduces new unknown IDs', async () => {
  const { store, db, projects, tasks, one, task } = await relationFixture();
  await db.changeSchema(tasks.id, { type: 'delete', name: 'Projects' });
  const initial = await store.read(one.path);
  const current = await store.save({
    path: initial.path,
    revision: initial.revision,
    frontmatter: {
      properties: {
        Tasks: [task.id, 'existing-unresolved'],
        custom: { keep: null },
      },
    },
  });
  await db.setCell({
    path: current.path,
    revision: current.revision,
    property: 'Tasks',
    value: ['existing-unresolved', 'new-unknown'],
  });
  expect((await store.read(one.path)).frontmatter.properties).toEqual({
    Tasks: ['existing-unresolved'],
    custom: { keep: null },
  });
  expect(
    (await db.get(projects.id)).schema.properties.find(
      (p) => p.name === 'Tasks'
    )?.reverse
  ).toBeUndefined();
});
