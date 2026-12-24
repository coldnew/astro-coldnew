import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { withWriterLock } from './writer-lock.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const workspace = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'workspace-lock-'))
  );
  roots.push(workspace);
  const root = path.join(workspace, 'pages');
  await mkdir(root);
  await writeFile(
    path.join(root, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const store = createContentStore(root);
  const note = await store.save({
    frontmatter: { title: 'Original', workspaceId: 'personal' },
    markdown: 'Protected source 中文🙂',
  });
  return {
    root,
    store,
    note,
    lock: path.join(root, '.workspace-writer.sqlite'),
  };
}
const configuration = {
  name: '.workspace-writer.sqlite',
  label: '筆記工作區',
  codePrefix: 'WORKSPACE',
  busyStatus: 503,
  createRoot: false,
};

test('reads and all mutations stop before recovering a live peer journal or changing any source', async () => {
  const f = await setup();
  const original = await readFile(path.join(f.root, f.note.path));
  await withWriterLock(
    f.root,
    async () => {
      for (const operation of [
        () => f.store.read(f.note.path),
        () => f.store.list(),
        () =>
          f.store.save({
            ...f.note,
            frontmatter: { title: 'Changed' },
            markdown: 'should not write',
          }),
        () =>
          f.store.transfer({
            path: f.note.path,
            revision: f.note.revision,
            workspaceId: 'blog',
          }),
      ])
        await expect(operation()).rejects.toMatchObject({
          code: 'WORKSPACE_BUSY',
          status: 503,
        });
      expect(await readFile(path.join(f.root, f.note.path))).toEqual(original);
      await expect(stat(path.join(f.root, '.move.json'))).rejects.toMatchObject(
        { code: 'ENOENT' }
      );
    },
    configuration
  );
  expect((await f.store.read(f.note.path)).revision).toBe(f.note.revision);
});

test('corrupt workspace coordination blocks operations without modifying source and can be recreated only after stopping writers', async () => {
  const f = await setup();
  await writeFile(f.lock, 'corrupt runtime database');
  const original = await readFile(path.join(f.root, f.note.path));
  await expect(f.store.list()).rejects.toMatchObject({
    code: 'WORKSPACE_LOCK_INVALID',
    status: 409,
  });
  expect(await readFile(f.lock, 'utf8')).toBe('corrupt runtime database');
  expect(await readFile(path.join(f.root, f.note.path))).toEqual(original);
  await rm(f.lock);
  expect((await f.store.read(f.note.path)).id).toBe(f.note.id);
});

test('a missing workspace root is not recreated by a read or write attempt', async () => {
  const f = await setup();
  await rm(f.root, { recursive: true });
  await expect(f.store.read(f.note.path)).rejects.toMatchObject({
    code: 'WORKSPACE_LOCK_UNAVAILABLE',
  });
  await expect(
    f.store.save({ ...f.note, markdown: 'must not recreate' })
  ).rejects.toMatchObject({ code: 'WORKSPACE_LOCK_UNAVAILABLE' });
  await expect(stat(f.root)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('a hardlinked coordination file cannot initialize or change an unrelated empty file', async () => {
  const f = await setup();
  const outside = path.join(path.dirname(f.root), 'empty-source');
  await writeFile(outside, '');
  await rm(f.lock);
  await link(outside, f.lock);
  await expect(f.store.list()).rejects.toMatchObject({
    code: 'WORKSPACE_LOCK_INVALID',
  });
  expect(await readFile(outside, 'utf8')).toBe('');
  expect(await readFile(path.join(f.root, f.note.path), 'utf8')).toContain(
    'Protected source 中文🙂'
  );
});
