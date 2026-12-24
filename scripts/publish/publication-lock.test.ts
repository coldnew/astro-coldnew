import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { withPublicationLock } from './publication-lock.mjs';
import { createPublicationStore } from './publication-store.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'publication-lock-'))
  );
  roots.push(root);
  return root;
}

for (const alias of [false, true]) {
  test(`a held OS lock rejects a competing writer${alias ? ' through a directory alias' : ''} without invoking it`, async () => {
    const root = await setup();
    let competingRoot = root;
    if (alias) {
      const parent = await setup();
      competingRoot = path.join(parent, 'alias');
      await symlink(root, competingRoot);
    }
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const first = withPublicationLock(root, async () => {
      entered();
      await gate;
      return 'first';
    });
    await ready;
    let calls = 0;
    try {
      await expect(
        withPublicationLock(competingRoot, async () => {
          calls++;
        })
      ).rejects.toMatchObject({ code: 'PUBLICATION_BUSY', status: 409 });
      expect(calls).toBe(0);
    } finally {
      release();
    }
    expect(await first).toBe('first');
    expect(
      await withPublicationLock(competingRoot, async () => 'explicit retry')
    ).toBe('explicit retry');
  });
}

test('an operation exception is preserved and the OS lock is released for a fresh attempt', async () => {
  const root = await setup();
  const cause = new Error('Original operation error');
  await expect(
    withPublicationLock(root, async () => {
      throw cause;
    })
  ).rejects.toBe(cause);
  expect(await withPublicationLock(root, async () => 'later')).toBe('later');
});

test('a corrupt runtime lock is preserved and does not block read-only manifest access', async () => {
  const root = await setup();
  const file = path.join(root, '.publication-writer.sqlite');
  await writeFile(file, 'not a database');
  let calls = 0;
  await expect(
    withPublicationLock(root, async () => {
      calls++;
    })
  ).rejects.toMatchObject({ code: 'PUBLICATION_LOCK_INVALID', status: 409 });
  expect(calls).toBe(0);
  expect(await readFile(file, 'utf8')).toBe('not a database');
  expect(
    await createPublicationStore(root, { notesRoot: root }).manifest()
  ).toEqual({ version: 1, entries: {} });
  await rm(file);
  expect(await withPublicationLock(root, async () => 'recreated')).toBe(
    'recreated'
  );
});

test('a symlink coordination file is rejected without touching its target', async () => {
  const root = await setup();
  const outside = path.join(root, 'outside');
  await writeFile(outside, 'untouched');
  await symlink(outside, path.join(root, '.publication-writer.sqlite'));
  await expect(withPublicationLock(root, async () => {})).rejects.toMatchObject(
    { code: 'PUBLICATION_LOCK_INVALID' }
  );
  expect(await readFile(outside, 'utf8')).toBe('untouched');
});

test('a real unwritable publication directory fails before invoking the writer', async () => {
  const root = await setup();
  const publications = path.join(root, 'publications');
  await mkdir(publications);
  await chmod(publications, 0o500);
  let calls = 0;
  try {
    await expect(
      withPublicationLock(publications, async () => {
        calls++;
      })
    ).rejects.toMatchObject({
      code: 'PUBLICATION_LOCK_UNAVAILABLE',
      status: 503,
    });
    expect(calls).toBe(0);
  } finally {
    await chmod(publications, 0o700);
  }
});
