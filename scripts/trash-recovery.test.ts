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

test('an actual killed writer leaves durable running intent and requires explicit recovery', async () => {
  const f = await setup();
  const page = await f.create('Killed writer');
  const code = `
    import { createContentStore } from ${JSON.stringify(new URL('./content-store.mjs', import.meta.url).href)};
    import { createTrashOperations } from ${JSON.stringify(new URL('./trash-operations.mjs', import.meta.url).href)};
    import { createTrashRecovery } from ${JSON.stringify(new URL('./trash-recovery.mjs', import.meta.url).href)};
    const store = createContentStore(${JSON.stringify(path.join(f.root, 'pages'))});
    const publications = { manifest: async () => ({ entries: {} }) };
    const operations = createTrashOperations({ store, publications });
    operations.move = async () => { console.log(JSON.stringify({ pid: process.pid })); setInterval(() => {}, 1000); await new Promise(() => {}); };
    const recovery = createTrashRecovery({ directory: ${JSON.stringify(f.directory)}, store, publications, operations });
    await recovery.move(await store.read(${JSON.stringify(page.path)}));
  `;
  const child = spawn(
    'rtk',
    ['proxy', process.execPath, '--input-type=module', '-e', code],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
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
    expect((await f.restart().retry(pending)).ok).toBe(true);
    expect((await f.store.read(page.path)).frontmatter.deletedAt).toBeTruthy();
  } finally {
    if (writerPid) process.kill(writerPid, 'SIGKILL');
    if (child.exitCode === null) child.kill('SIGTERM');
  }
});
