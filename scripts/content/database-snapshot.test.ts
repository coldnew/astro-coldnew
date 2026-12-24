import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { parseKnowledge } from '../../src/lib/knowledge-syntax.ts';
import { createContentStore } from './content-store.mjs';
import { snapshotDatabaseViews } from './database-snapshot.mjs';
import { createDatabases } from './databases.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

test('linked views become static tables of the allowed rows only', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'snap-'));
  roots.push(root);
  const store = createContentStore(root);
  let n = 0;
  const db = createDatabases({
    store,
    save: (payload: Record<string, unknown>) =>
      store.save(payload.path ? payload : { ...payload, path: `p${++n}.mdx` }),
  });
  const page = await db.create({ workspaceId: 'personal', title: '書單' });
  await db.changeSchema(page.id, {
    type: 'views',
    views: [
      { name: '全部', type: 'table' },
      {
        name: '讀完',
        type: 'table',
        filter: [{ property: '狀態', op: 'is', value: '完成' }],
        hidden: ['標籤'],
      },
    ],
  });
  const pub = await db.addRow(page.id, {
    title: '公開的書',
    values: { 狀態: '完成' },
  });
  await db.addRow(page.id, { title: '私人的書', values: { 狀態: '完成' } });
  const source = `前言\n\n<DatabaseView database="${page.id}" view="讀完" />\n\n後記 {/* 保留 */}\n`;
  const out = await snapshotDatabaseViews(source, {
    store,
    include: (id: string) => id === pub.id,
    rowUrl: (id: string) => (id === pub.id ? '/blog/pub/' : ''),
  });
  expect(out.startsWith('前言\n\n<DatabaseView ')).toBe(true);
  expect(out.endsWith('\n\n後記 {/* 保留 */}\n')).toBe(true);
  expect(out).not.toContain('私人的書');
  const node = parseKnowledge(out, 'mdx').children[1] as {
    attributes: { name: string; value: string }[];
  };
  const data = JSON.parse(
    node.attributes.find((a) => a.name === 'data')?.value ?? '{}'
  );
  expect(data).toEqual({
    title: '書單',
    view: '讀完',
    columns: ['名稱', '狀態', '日期'],
    rows: [{ title: '公開的書', url: '/blog/pub/', cells: ['完成', ''] }],
  });
  const missing = await snapshotDatabaseViews(
    '<DatabaseView database="nope" />\n',
    { store, include: () => true }
  );
  expect(missing).toContain('data="{&quot;missing&quot;:true}"');
  expect(
    await snapshotDatabaseViews('no views\n', { store, include: () => true })
  ).toBe('no views\n');
});
