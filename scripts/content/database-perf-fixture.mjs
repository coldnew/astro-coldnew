// Shared 5,000-row database fixture. The unit suite uses it for correctness;
// scripts/content/perf-database.mjs uses it to measure the 100 ms product target
// without competing test workers.
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createContentStore } from './content-store.mjs';
import { createDatabases } from './databases.mjs';

export const LARGE_DATABASE_ROWS = 5000;
export const DATABASE_GET_TARGET_MS = 100;

export function largeDatabaseCsv(rows = LARGE_DATABASE_ROWS) {
  const lines = ['名稱,數字,狀態,日期'];
  for (let i = 0; i < rows; i++)
    lines.push(
      `列 ${i},${i},${i % 2 ? '進行中' : '完成'},2026-11-0${(i % 9) + 1}`
    );
  return lines.join('\n');
}

export async function createLargeDatabase({
  rows = LARGE_DATABASE_ROWS,
  root,
} = {}) {
  const dir = root ?? (await mkdtemp(path.join(os.tmpdir(), 'db-perf-')));
  const store = createContentStore(dir);
  let count = 0;
  const db = createDatabases({
    store,
    save: (payload) =>
      store.save(
        payload.path ? payload : { ...payload, path: `page-${++count}.mdx` }
      ),
    saveMany: (payloads) =>
      store.createMany(
        payloads.map((payload) => ({ ...payload, path: `page-${++count}.mdx` }))
      ),
  });
  const page = await db.create({ workspaceId: 'personal', title: '大表' });
  const started = performance.now();
  const { added } = await db.importCsv(page.id, largeDatabaseCsv(rows));
  const importMs = performance.now() - started;
  return { root: dir, db, pageId: page.id, added, importMs };
}

export async function sampleDatabaseGet(db, pageId, samples, rows) {
  const times = [];
  for (let i = 0; i < samples; i++) {
    const at = performance.now();
    const data = await db.get(pageId);
    times.push(performance.now() - at);
    if (data.rows.length !== rows)
      throw new Error(`expected ${rows} rows, got ${data.rows.length}`);
  }
  return times;
}

export function summarize(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  return { min: sorted[0], median: at(0.5), p95: at(0.95), max: sorted.at(-1) };
}
