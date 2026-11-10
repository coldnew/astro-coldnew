import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { createDatabaseOperations } from './database-operations.mjs';
import { createDatabases } from './databases.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'database-operations-'));
  roots.push(root);
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const directory = path.join(root, 'operations', 'databases');
  const store = createContentStore(pages, { workspaceLayout: false });
  let count = 0;
  const save = (payload: Record<string, unknown>) =>
    store.save(
      payload.path
        ? payload
        : {
            ...payload,
            path: `page-${++count}.mdx`,
          }
    );
  const db = createDatabases({ store, save });
  const database = await db.create({ workspaceId: 'personal', title: 'DB' });
  const first = await db.addRow(database.id, {
    title: 'First',
    values: { 狀態: '進行中' },
  });
  const second = await db.addRow(database.id, {
    title: 'Second',
    values: { 狀態: '完成' },
  });
  return { root, pages, directory, store, save, db, database, first, second };
}

test('adding a two-way relation rejects a foreign workspace before either schema changes', async () => {
  const f = await setup();
  const foreign = await f.db.create({
    workspaceId: 'foreign',
    title: 'Other workspace',
  });
  const tracker = createDatabases({
    store: f.store,
    save: f.save,
    operationsDirectory: f.directory,
  });
  const before = await f.store.list();
  await expect(
    tracker.changeSchema(f.database.id, {
      type: 'add',
      property: {
        name: 'Foreign',
        type: 'relation',
        database: foreign.id,
        twoWay: true,
      },
    })
  ).rejects.toThrow(/工作區/);
  expect(await f.store.list()).toEqual(before);
  await tracker.changeSchema(f.database.id, {
    type: 'add',
    property: {
      name: 'Foreign',
      type: 'relation',
      database: foreign.id,
      twoWay: false,
    },
  });
  expect((await f.store.read(foreign.path)).revision).toBe(foreign.revision);
  expect(
    (await f.store.read(f.database.path)).frontmatter.database.properties
  ).toContainEqual({ name: 'Foreign', type: 'relation', database: foreign.id });
});

test('a partial two-way relation creation retains both original schemas for explicit restart review', async () => {
  const f = await setup();
  const partner = await f.db.create({
    workspaceId: 'personal',
    title: 'Partner',
  });
  const tracker = createDatabases({
    store: f.store,
    operationsDirectory: f.directory,
    save: (payload: Record<string, unknown>) => {
      if (payload.path === f.database.path)
        throw new Error('primary schema disk failure');
      return f.save(payload);
    },
  });
  await expect(
    tracker.changeSchema(f.database.id, {
      type: 'add',
      property: {
        name: 'Partner',
        type: 'relation',
        database: partner.id,
        twoWay: true,
      },
    })
  ).rejects.toMatchObject({ code: 'DATABASE_OPERATION_PARTIAL' });
  const changed = await f.store.read(partner.path);
  expect(changed.frontmatter.database.properties).toContainEqual({
    name: 'DB',
    type: 'relation',
    database: f.database.id,
    reverse: 'Partner',
  });
  expect((await f.store.read(f.database.path)).revision).toBe(
    f.database.revision
  );
  const before = await f.store.list();
  const restarted = createDatabases({
    store: f.store,
    save: f.save,
    operationsDirectory: f.directory,
  });
  const [report] = (await restarted.get(f.database.id)).recovery;
  expect(report).toMatchObject({ confirmed: 1, prepared: 1 });
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: partner.id, status: 'written' })
  );
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.database.id, status: 'unchanged' })
  );
  expect(await f.store.list()).toEqual(before);
  await restarted.reviewOperation(f.database.id, report.id);
  expect(await f.store.list()).toEqual(before);
});

test('restart exposes partial rename scope and confirms receipts without rewriting sources', async () => {
  const f = await setup();
  let writes = 0;
  const db = createDatabases({
    store: f.store,
    operationsDirectory: f.directory,
    save: (payload: Record<string, unknown>) => {
      if (++writes === 2) throw new Error('disk unavailable');
      return f.save(payload);
    },
  });
  await expect(
    db.changeSchema(f.database.id, { type: 'rename', from: '狀態', to: '進度' })
  ).rejects.toThrow();
  const restarted = createDatabases({
    store: f.store,
    save: f.save,
    operationsDirectory: f.directory,
  });
  const before = await f.store.list();
  const report = (await restarted.get(f.database.id)).recovery;
  expect(report).toHaveLength(1);
  expect(report[0]).toMatchObject({ confirmed: 1, prepared: 1 });
  expect(report[0].targets).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: f.first.id, status: 'written' }),
      expect.objectContaining({ id: f.second.id, status: 'unchanged' }),
      expect.objectContaining({ id: f.database.id, status: 'unchanged' }),
    ])
  );
  expect(await f.store.list()).toEqual(before);
  await restarted.reviewOperation(f.database.id, report[0].id);
  expect((await restarted.get(f.database.id)).recovery).toEqual([]);
  expect(await f.store.list()).toEqual(before);
  const audit = JSON.parse(
    await readFile(path.join(f.directory, `${report[0].id}.json`), 'utf8')
  );
  expect(audit.state).toBe('reviewed');
  expect(JSON.stringify(audit)).not.toContain('進行中');
});

test('a receipt failure prevents the first source write, and successful callbacks leave no pending report', async () => {
  const f = await setup();
  const before = await f.store.read(f.first.path);
  const tracker = createDatabaseOperations({
    directory: f.directory,
    store: f.store,
    writeJson: async () => {
      throw new Error('ENOSPC');
    },
  });
  await expect(
    tracker.run(f.database.id, 'test', () =>
      tracker.save(f.save, {
        path: f.first.path,
        revision: f.first.revision,
        frontmatter: { properties: { 狀態: 'changed' } },
      })
    )
  ).rejects.toThrow('ENOSPC');
  expect((await f.store.read(f.first.path)).revision).toBe(before.revision);
  const db = createDatabases({
    store: f.store,
    save: f.save,
    operationsDirectory: f.directory,
  });
  await db.changeSchema(f.database.id, {
    type: 'rename',
    from: '狀態',
    to: '進度',
  });
  expect((await db.get(f.database.id)).recovery).toEqual([]);
});

test('an active operation cannot be acknowledged by another coordinator; changed sources are only reported', async () => {
  const f = await setup();
  const first = createDatabaseOperations({
    directory: f.directory,
    store: f.store,
  });
  const second = createDatabaseOperations({
    directory: f.directory,
    store: f.store,
  });
  let release!: () => void;
  let ready!: () => void;
  const waiting = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const operation = first.run(f.database.id, 'active', async () => {
    await first.save(f.save, {
      path: f.first.path,
      revision: f.first.revision,
      frontmatter: { properties: { 狀態: 'new' } },
    });
    ready();
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    throw new Error('interrupted');
  });
  // Attach rejection handling before releasing the simulated failure.
  const failed = expect(operation).rejects.toThrow('interrupted');
  await waiting;
  const [report] = await second.pending(f.database.id);
  await expect(second.review(f.database.id, report.id)).rejects.toMatchObject({
    code: 'DATABASE_OPERATION_BUSY',
  });
  release();
  await failed;
  const current = await f.store.read(f.first.path);
  await f.save({
    path: current.path,
    revision: current.revision,
    markdown: 'external edit',
  });
  expect((await second.pending(f.database.id))[0].targets).toContainEqual(
    expect.objectContaining({ id: f.first.id, status: 'changed' })
  );
});

test('SIGKILL after source commit and before acknowledgement is discovered by a fresh process', async () => {
  const f = await setup();
  const marker = path.join(f.root, 'ready.json');
  const script = path.join(f.root, 'writer.mjs');
  await writeFile(
    script,
    `
    import { writeFile } from 'node:fs/promises';
    import { createContentStore } from ${JSON.stringify(new URL('./content-store.mjs', import.meta.url).href)};
    import { createDatabases } from ${JSON.stringify(new URL('./databases.mjs', import.meta.url).href)};
    const store = createContentStore(${JSON.stringify(f.pages)}, { workspaceLayout: false });
    const db = createDatabases({ store, operationsDirectory: ${JSON.stringify(f.directory)}, save: async payload => {
      const result = await store.save(payload);
      await writeFile(${JSON.stringify(marker)}, JSON.stringify({ pid: process.pid }));
      await new Promise(() => setInterval(() => {}, 1000));
      return result;
    }});
    await db.changeSchema(${JSON.stringify(f.database.id)}, { type: 'rename', from: '狀態', to: '進度' });
  `
  );
  const child = spawn('rtk', ['proxy', 'node', '--import', 'tsx', script], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let writer = 0;
  try {
    const deadline = Date.now() + 10000;
    while (!writer && Date.now() < deadline) {
      try {
        writer = JSON.parse(await readFile(marker, 'utf8')).pid;
      } catch {
        await delay(20);
      }
    }
    expect(writer).toBeGreaterThan(0);
    process.kill(writer, 'SIGKILL');
    let exited = false;
    while (!exited && Date.now() < deadline) {
      try {
        process.kill(writer, 0);
        await delay(20);
      } catch {
        exited = true;
      }
    }
    expect(exited).toBe(true);
    const restarted = createDatabases({
      store: f.store,
      save: f.save,
      operationsDirectory: f.directory,
    });
    const [report] = (await restarted.get(f.database.id)).recovery;
    expect(report).toMatchObject({ confirmed: 0, prepared: 1 });
    expect(report.targets).toContainEqual(
      expect.objectContaining({ id: f.first.id, status: 'written' })
    );
    expect(report.targets).toContainEqual(
      expect.objectContaining({ id: f.second.id, status: 'unchanged' })
    );
    await restarted.reviewOperation(f.database.id, report.id);
    expect((await restarted.get(f.database.id)).recovery).toEqual([]);
  } finally {
    if (writer) {
      try {
        process.kill(writer, 'SIGKILL');
      } catch {}
    }
    child.kill('SIGKILL');
  }
}, 20000);

test('malformed receipts are preserved and never silently treated as complete', async () => {
  const f = await setup();
  await mkdir(f.directory, { recursive: true });
  const file = path.join(f.directory, `${crypto.randomUUID()}.json`);
  await writeFile(file, '{broken');
  const tracker = createDatabaseOperations({
    directory: f.directory,
    store: f.store,
  });
  await expect(tracker.pending(f.database.id)).rejects.toThrow();
  expect(await readFile(file, 'utf8')).toBe('{broken');
  expect(await readdir(f.directory)).toHaveLength(1);
});

test('CSV imports retain the supplied batch writer and default writer while recording new row receipts', async () => {
  for (const batch of [false, true]) {
    const f = await setup();
    let batchCalls = 0;
    const db = createDatabases({
      store: f.store,
      save: f.save,
      operationsDirectory: f.directory,
      ...(batch
        ? {
            saveMany: async (payloads: Record<string, unknown>[]) => {
              batchCalls++;
              return f.store.createMany(
                payloads.map((payload) => ({
                  ...payload,
                  path: `${crypto.randomUUID()}.mdx`,
                }))
              );
            },
          }
        : {}),
    });
    const result = await db.importCsv(
      f.database.id,
      '名稱,狀態\nImported,完成\nOther,進行中'
    );
    expect(result.added).toBe(2);
    expect(batchCalls).toBe(batch ? 1 : 0);
    expect((await db.get(f.database.id)).rows).toHaveLength(4);
    expect((await db.get(f.database.id)).recovery).toEqual([]);
    const files = (await readdir(f.directory)).filter((name) =>
      name.endsWith('.json')
    );
    expect(files).toHaveLength(1);
    const record = JSON.parse(
      await readFile(path.join(f.directory, files[0]), 'utf8')
    );
    expect(
      record.steps.filter(
        (step: { revision: string | null }) => step.revision === null
      )
    ).toHaveLength(2);
    expect(record.state).toBe('completed');
  }
});

test('an unfinished temporary receipt is preserved while committed receipts remain readable', async () => {
  const f = await setup();
  const tracker = createDatabaseOperations({
    directory: f.directory,
    store: f.store,
  });
  await expect(
    tracker.run(f.database.id, 'partial', async () => {
      await tracker.save(f.save, {
        path: f.first.path,
        revision: f.first.revision,
        markdown: 'written',
      });
      throw new Error('stop');
    })
  ).rejects.toThrow('stop');
  const [report] = await tracker.pending(f.database.id);
  const temp = path.join(
    f.directory,
    report.id,
    `.2.json.${crypto.randomUUID()}.tmp`
  );
  await writeFile(temp, '{torn');
  expect((await tracker.pending(f.database.id))[0]).toEqual(report);
  expect(await readFile(temp, 'utf8')).toBe('{torn');
  const receipt = path.join(f.directory, report.id, '1.json');
  await writeFile(receipt, '{corrupt');
  await expect(tracker.pending(f.database.id)).rejects.toThrow();
  expect(await readFile(receipt, 'utf8')).toBe('{corrupt');
});

test('large interrupted journals remain inspectable with a low file descriptor limit', async () => {
  const f = await setup();
  const id = crypto.randomUUID();
  const receipts = path.join(f.directory, id);
  await mkdir(receipts, { recursive: true });
  const reference = (page: typeof f.first) => ({
    id: page.id,
    path: page.path,
    revision: page.revision,
    workspaceId: page.workspaceId,
  });
  await writeFile(
    path.join(f.directory, `${id}.json`),
    JSON.stringify({
      version: 1,
      id,
      databaseId: f.database.id,
      label: 'Interrupted bulk import',
      state: 'pending',
      startedAt: new Date().toISOString(),
      scope: [f.database, f.first, f.second].map(reference),
      steps: [],
    })
  );
  for (let offset = 0; offset < 768; offset += 32)
    await Promise.all(
      Array.from({ length: 32 }, (_, index) => {
        const number = offset + index + 1;
        return writeFile(
          path.join(receipts, `${number}.json`),
          JSON.stringify({
            ...reference(f.first),
            expectedRevision: f.first.revision,
            confirmed: false,
          })
        );
      })
    );
  await writeFile(
    path.join(receipts, 'confirmed.json'),
    JSON.stringify({ count: 400 })
  );
  const resultFile = path.join(f.root, 'result.json');
  const script = path.join(f.root, 'reader.mjs');
  await writeFile(
    script,
    `
    import { writeFile } from 'node:fs/promises';
    import { createDatabaseOperations } from ${JSON.stringify(new URL('./database-operations.mjs', import.meta.url).href)};
    const tracker = createDatabaseOperations({ directory: ${JSON.stringify(f.directory)}, store: { list: async () => ${JSON.stringify(await f.store.list())} } });
    const results = await Promise.all(Array.from({ length: 8 }, () => tracker.pending(${JSON.stringify(f.database.id)})));
    if (results.some(result => JSON.stringify(result) !== JSON.stringify(results[0]))) throw new Error('Concurrent reports differ');
    await writeFile(${JSON.stringify(resultFile)}, JSON.stringify(results[0]));
  `
  );
  const before = await f.store.list();
  const child = spawn(
    'rtk',
    [
      'proxy',
      'bash',
      '-c',
      'ulimit -n 128; exec rtk proxy "$1" "$2"',
      'database-reader',
      process.execPath,
      script,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  child.stdout.resume();
  const code = await new Promise((resolve) => child.once('exit', resolve));
  expect(code, stderr).toBe(0);
  const [report] = JSON.parse(await readFile(resultFile, 'utf8'));
  expect(report).toMatchObject({ id, confirmed: 400, prepared: 768 });
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.first.id, status: 'written' })
  );
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.second.id, status: 'unchanged' })
  );
  expect(await f.store.list()).toEqual(before);
}, 20000);
