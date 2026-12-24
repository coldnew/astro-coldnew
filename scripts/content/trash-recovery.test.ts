import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import { ContentError } from './content-errors.mjs';
import { createContentStore } from './content-store.mjs';
import { createTrashOperations } from './trash-operations.mjs';
import { createTrashRecovery } from './trash-recovery.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'trash-recovery-'))
  );
  roots.push(root);
  await mkdir(path.join(root, 'pages'));
  const store = createContentStore(path.join(root, 'pages'));
  const entries: Record<string, { snapshot: string }> = {};
  const failed = new Set<string>();
  const publications = {
    async manifest() {
      return { entries: structuredClone(entries) };
    },
    async withdraw(id: string, snapshot: string) {
      if (failed.has(id)) throw new ContentError('Fixture unavailable', 503);
      if (entries[id]?.snapshot !== snapshot)
        throw new ContentError('Snapshot changed', 409);
      delete entries[id];
    },
  };
  const directory = path.join(root, 'operations');
  const operations = createTrashOperations({ store, publications });
  const restart = (override = operations) =>
    createTrashRecovery({
      directory,
      store,
      publications,
      operations: override,
    });
  const create = (title: string, parentId?: string, workspaceId = 'personal') =>
    store.save({
      frontmatter: { title, workspaceId, parentId },
      markdown: 'PRIVATE BODY MUST NOT ENTER JOURNAL',
    });
  return {
    root,
    store,
    entries,
    failed,
    publications,
    directory,
    operations,
    restart,
    create,
  };
}
test('unfinished withdrawal survives service recreation, is read-only until confirmed, and uses current snapshot CAS', async () => {
  const f = await setup();
  const page = await f.create('Recovery title');
  f.entries[page.id] = { snapshot: 'original' };
  f.failed.add(page.id);
  expect((await f.restart().move(page)).ok).toBe(false);
  const recovery = f.restart();
  const [pending] = await recovery.list('personal');
  expect(pending.local).toEqual({ total: 1, trashed: 1, live: 0, missing: 0 });
  expect(pending.publications).toBe(1);
  expect(pending.canRetry).toBe(true);
  const contents = await Promise.all(
    (await readdir(f.directory)).map((file) =>
      readFile(path.join(f.directory, file), 'utf8')
    )
  );
  expect(contents.join('')).not.toContain('PRIVATE BODY');
  for (const file of await readdir(f.directory))
    expect((await stat(path.join(f.directory, file))).mode & 0o777).toBe(0o600);
  await recovery.list('personal');
  expect(f.entries[page.id]).toBeDefined();
  expect(await recovery.list('other')).toEqual([]);
  await expect(
    recovery.retry({ ...pending, workspaceId: 'other' })
  ).rejects.toThrow('其他工作區');
  f.entries[page.id] = { snapshot: 'new selection' };
  f.failed.clear();
  await expect(recovery.retry(pending)).rejects.toThrow('已變更');
  expect(f.entries[page.id]).toBeDefined();
  const [reviewed] = await f.restart().list('personal');
  expect((await f.restart().retry(reviewed)).ok).toBe(true);
  expect(await f.restart().list('personal')).toEqual([]);
  expect(f.entries[page.id]).toBeUndefined();
  expect((await f.store.read(page.path)).markdown).toBe(
    'PRIVATE BODY MUST NOT ENTER JOURNAL'
  );
});
test('interrupted root deletion recovers the remaining child without expanding into unrelated trash', async () => {
  const f = await setup();
  const parent = await f.create('parent');
  const child = await f.create('child', parent.id);
  const trashed = await f.store.trash(parent);
  const unrelated = await f.store.trash(await f.create('unrelated'));
  const interrupted = f.restart({
    ...f.operations,
    async purge() {
      await unlink(path.join(f.root, 'pages', parent.path));
      throw new Error('Simulated process interruption');
    },
  });
  expect((await interrupted.purge(trashed, 'personal')).ok).toBe(false);
  const [pending] = await f.restart().list('personal');
  expect(pending.local.missing).toBe(1);
  expect(pending.pages.find((page) => page.id === child.id)?.state).toBe(
    'trashed'
  );
  expect((await f.restart().retry(pending)).ok).toBe(true);
  await expect(f.store.read(child.path)).rejects.toMatchObject({ status: 404 });
  expect(
    (await f.store.read(unrelated.path)).frontmatter.deletedAt
  ).toBeTruthy();
  expect(await f.restart().list('personal')).toEqual([]);
});
test('restored or expanded groups require manual inspection, and dismissal changes only the journal', async () => {
  const f = await setup();
  const page = await f.create('parent');
  f.entries[page.id] = { snapshot: 'public' };
  f.failed.add(page.id);
  const moved = await f.restart().move(page);
  await f.store.restore(moved.post);
  const [pending] = await f.restart().list('personal');
  expect(pending.canRetry).toBe(false);
  await expect(f.restart().retry(pending)).rejects.toThrow('已還原');
  await f.restart().dismiss(pending);
  expect(await f.restart().list('personal')).toEqual([]);
  expect((await f.store.read(page.path)).frontmatter.deletedAt).toBeFalsy();
  expect(f.entries[page.id]).toBeDefined();
});
test('missing intent storage prevents file deletion rather than bypassing recovery', async () => {
  const f = await setup();
  const page = await f.store.trash(await f.create('keep'));
  await symlink(path.join(f.root, 'pages'), f.directory);
  const result = await f.restart().purge(page, 'personal');
  expect(result.ok).toBe(false);
  expect((await f.store.read(page.path)).id).toBe(page.id);
});
test('a crash after intent creation and before mutation leaves a retryable original group', async () => {
  const f = await setup();
  const page = await f.create('before write');
  const interrupted = f.restart({
    ...f.operations,
    async move() {
      throw new Error('Interrupted');
    },
  });
  await expect(interrupted.move(page)).rejects.toThrow('Interrupted');
  const [pending] = await f.restart().list('personal');
  expect(pending.local.live).toBe(1);
  expect(pending.canRetry).toBe(true);
  // A newly added child was not part of the recorded operation.
  await f.create('new child', page.id);
  const [expanded] = await f.restart().list('personal');
  expect(expanded.canRetry).toBe(false);
  await expect(f.restart().retry(expanded)).rejects.toThrow('新子頁');
  expect((await f.store.read(page.path)).frontmatter.deletedAt).toBeFalsy();
});
test('invalid journal versions are visible errors and never mutate note files', async () => {
  const f = await setup();
  const page = await f.create('keep');
  await expect(
    f
      .restart({
        ...f.operations,
        async move() {
          throw new Error('Interrupted');
        },
      })
      .move(page)
  ).rejects.toThrow();
  const [file] = await readdir(f.directory);
  const record = JSON.parse(
    await readFile(path.join(f.directory, file), 'utf8')
  );
  await writeFile(
    path.join(f.directory, file),
    JSON.stringify({ ...record, version: 99 })
  );
  await expect(f.restart().list('personal')).rejects.toThrow('格式不相容');
  expect((await f.store.read(page.path)).frontmatter.deletedAt).toBeFalsy();
});

test('partial restoration survives restart and only restores the remaining original pages', async () => {
  const f = await setup();
  const parent = await f.create('restore parent');
  const child = await f.create('restore child', parent.id);
  const grand = await f.create('restore grand', child.id);
  const deleted = await f.store.trash(parent);
  let attempts = 0;
  const interruptedStore = {
    ...f.store,
    async restoreOne(payload: unknown) {
      if (++attempts === 2) throw new ContentError('Fixture disk full', 507);
      return f.store.restoreOne(payload);
    },
  };
  const recovery = createTrashRecovery({
    directory: f.directory,
    store: interruptedStore,
    publications: f.publications,
    operations: f.operations,
  });
  const result = await recovery.restore(deleted);
  expect(result.ok).toBe(false);
  expect(result.restored).toBe(1);
  expect(result.total).toBe(3);
  expect(result.message).toContain('Fixture disk full');
  const savedParent = await f.store.read(parent.path);
  const [pending] = await f.restart().list('personal');
  expect(pending.kind).toBe('restore');
  expect(pending.canRetry).toBe(true);
  expect(
    pending.pages.map((page: { state: string }) => page.state).sort()
  ).toEqual(['pending', 'pending', 'restored']);
  await f.restart().list('personal');
  expect((await f.store.read(child.path)).frontmatter.deletedAt).toBeTruthy();
  const unrelated = await f.store.trash(await f.create('unrelated'));
  const success = await f.restart().retry(pending);
  expect(success.ok).toBe(true);
  expect(success.restored).toBe(3);
  expect((await f.store.read(parent.path)).revision).toBe(savedParent.revision);
  const restoredChild = await f.store.read(child.path);
  const restoredGrand = await f.store.read(grand.path);
  expect(restoredChild.frontmatter).toMatchObject({
    parentId: parent.id,
    published: false,
  });
  expect(restoredGrand.frontmatter).toMatchObject({
    parentId: child.id,
    published: false,
  });
  expect(restoredGrand.frontmatter.deletedAt).toBeUndefined();
  expect(restoredGrand.markdown).toBe('PRIVATE BODY MUST NOT ENTER JOURNAL');
  expect((await f.store.read(unrelated.path)).revision).toBe(
    unrelated.revision
  );
  expect(await f.restart().list('personal')).toEqual([]);
  const journals = await Promise.all(
    (await readdir(f.directory)).map((file) =>
      readFile(path.join(f.directory, file), 'utf8')
    )
  );
  expect(journals.join('')).not.toContain('PRIVATE BODY');
});

test.each([
  'pending',
  'restored',
  'missing',
  'moved',
  'duplicate',
])('restoration refuses %s sources changed after interruption', async (kind) => {
  const f = await setup();
  const parent = await f.create('guard parent');
  const child = await f.create('guard child', parent.id);
  const deleted = await f.store.trash(parent);
  const interrupted = createTrashRecovery({
    directory: f.directory,
    store: {
      ...f.store,
      async restoreOne(payload: { id: string }) {
        if (payload.id === child.id) throw new Error('Interrupted');
        return f.store.restoreOne(payload);
      },
    },
    publications: f.publications,
    operations: f.operations,
  });
  await interrupted.restore(deleted);
  const [original] = await f.restart().list('personal');
  const changed = await f.store.read(
    kind === 'restored' ? parent.path : child.path
  );
  if (kind === 'missing') await unlink(path.join(f.root, 'pages', child.path));
  else if (kind === 'duplicate')
    await writeFile(
      path.join(f.root, 'pages', 'duplicate.mdx'),
      await readFile(path.join(f.root, 'pages', child.path))
    );
  else if (kind === 'moved') {
    const file = path.join(f.root, 'pages', child.path);
    await writeFile(
      file,
      (await readFile(file, 'utf8'))
        .replace('workspaceId: personal', 'workspaceId: blog')
        .replace(/^parentId:.*\n/m, '')
    );
  } else
    await f.store.save({
      ...changed,
      frontmatter: {},
      markdown: 'External edit must remain',
    });
  const before = await f.store.list();
  await expect(f.restart().retry(original)).rejects.toThrow('已變更');
  const [pending] = await f.restart().list('personal');
  expect(pending.canRetry).toBe(false);
  await expect(f.restart().retry(pending)).rejects.toThrow('不會覆寫或重建');
  expect(await f.store.list()).toEqual(before);
});

test('unavailable restore journal prevents any restoration', async () => {
  const f = await setup();
  const page = await f.store.trash(await f.create('journal guard'));
  await symlink(path.join(f.root, 'pages'), f.directory);
  await expect(f.restart().restore(page)).rejects.toThrow('路徑無效');
  expect((await f.store.read(page.path)).revision).toBe(page.revision);
});

test('concurrent retries acquire one restore operation and never replace its receipt', async () => {
  const f = await setup();
  const parent = await f.create('concurrent parent');
  const child = await f.create('concurrent child', parent.id);
  const deleted = await f.store.trash(parent);
  const interrupted = createTrashRecovery({
    directory: f.directory,
    store: {
      ...f.store,
      async restoreOne(payload: { id: string }) {
        if (payload.id === child.id) throw new Error('Interrupted');
        return f.store.restoreOne(payload);
      },
    },
    publications: f.publications,
    operations: f.operations,
  });
  await interrupted.restore(deleted);
  const [pending] = await f.restart().list('personal');
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let calls = 0;
  const recovery = createTrashRecovery({
    directory: f.directory,
    store: {
      ...f.store,
      async restoreOne(payload: unknown) {
        calls++;
        entered();
        await gate;
        return f.store.restoreOne(payload);
      },
    },
    publications: f.publications,
    operations: f.operations,
  });
  const outcomes = Promise.allSettled([
    recovery.retry(pending),
    recovery.retry(pending),
  ]);
  await ready;
  release();
  const results = await outcomes;
  expect(
    results.filter((result) => result.status === 'fulfilled')
  ).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(
    1
  );
  expect(calls).toBe(1);
  expect(await f.restart().list('personal')).toEqual([]);
  expect(
    (await f.store.read(child.path)).frontmatter.deletedAt
  ).toBeUndefined();
});

test.each([
  'move',
  'restore',
])('an actual killed %s writer leaves durable intent and requires explicit recovery', async (kind) => {
  const f = await setup();
  const page = await f.create('Killed writer');
  const nested =
    kind === 'restore' ? await f.create('Pending child', page.id) : undefined;
  if (kind === 'restore') await f.store.trash(page);
  const code = `
    import { createContentStore } from ${JSON.stringify(new URL('./content-store.mjs', import.meta.url).href)};
    import { createTrashOperations } from ${JSON.stringify(new URL('./trash-operations.mjs', import.meta.url).href)};
    import { createTrashRecovery } from ${JSON.stringify(new URL('./trash-recovery.mjs', import.meta.url).href)};
    const store = createContentStore(${JSON.stringify(path.join(f.root, 'pages'))});
    const publications = { manifest: async () => ({ entries: {} }) };
    const operations = createTrashOperations({ store, publications });
    const pause = async () => { console.log(JSON.stringify({ pid: process.pid })); setInterval(() => {}, 1000); await new Promise(() => {}); };
    if (${JSON.stringify(kind)} === 'restore') {
      const original = store.restoreOne;
      store.restoreOne = async (payload) => { await original(payload); await pause(); };
    } else operations.move = pause;
    const recovery = createTrashRecovery({ directory: ${JSON.stringify(f.directory)}, store, publications, operations });
    await recovery[${JSON.stringify(kind)}](await store.read(${JSON.stringify(page.path)}));
  `;
  const child = spawn(
    'rtk',
    ['proxy', process.execPath, '--input-type=module', '-e', code],
    {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let writerPid: number | undefined;
  try {
    writerPid = await new Promise<number>((resolve, reject) => {
      let output = '';
      const timer = setTimeout(
        () => reject(new Error('Writer did not reach persisted intent')),
        3000
      );
      child.stdout.on('data', (chunk) => {
        output += chunk;
        if (output.includes('\n')) {
          clearTimeout(timer);
          resolve(JSON.parse(output.split('\n')[0]).pid);
        }
      });
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    const exited = new Promise((resolve) => child.once('exit', resolve));
    process.kill(writerPid, 'SIGKILL');
    writerPid = undefined;
    await exited;
    const [file] = await readdir(f.directory);
    expect(
      JSON.parse(await readFile(path.join(f.directory, file), 'utf8')).state
    ).toBe('running');
    const [pending] = await f.restart().list('personal');
    expect(pending.canRetry).toBe(true);
    expect((await f.store.read(page.path)).frontmatter.deletedAt).toBeFalsy();
    const acknowledged = (await f.store.read(page.path)).revision;
    if (nested) {
      expect(
        (await f.store.read(nested.path)).frontmatter.deletedAt
      ).toBeTruthy();
      expect(
        pending.pages.find((item: { id: string }) => item.id === page.id)?.state
      ).toBe('restored');
    }
    expect((await f.restart().retry(pending)).ok).toBe(true);
    if (nested) {
      expect(
        (await f.store.read(nested.path)).frontmatter.deletedAt
      ).toBeUndefined();
      expect((await f.store.read(page.path)).revision).toBe(acknowledged);
    } else
      expect(
        (await f.store.read(page.path)).frontmatter.deletedAt
      ).toBeTruthy();
  } finally {
    if (writerPid) process.kill(writerPid, 'SIGKILL');
    if (child.exitCode === null) child.kill('SIGTERM');
  }
});
