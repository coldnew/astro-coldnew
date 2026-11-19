import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { createFileOperationReceipts } from './file-operation-receipts.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'file-operation-'));
  roots.push(root);
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const store = createContentStore(pages, { workspaceLayout: false });
  const note = await store.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note' },
    markdown: 'before',
  });
  const receipts = createFileOperationReceipts({
    directory: path.join(root, 'operations'),
    store,
  });
  return { store, note, receipts };
}

test.each([
  ['null', null],
  ['undefined', undefined],
])('an operation rejected with %s keeps that value', async (_, value) => {
  const f = await setup();
  // Nothing written yet: the rejection passes through unchanged.
  await expect(
    f.receipts.run(f.note.id, 'nothing', async () => {
      throw value;
    })
  ).rejects.toBe(value);
  // After a write the partial-operation error carries it as its cause.
  const partial = await f.receipts
    .run(f.note.id, 'partial', async () => {
      await f.receipts.save((payload) => f.store.save(payload), {
        ...f.note,
        markdown: 'after',
      });
      throw value;
    })
    .then(
      () => {
        throw new Error('expected a rejection');
      },
      (error: unknown) => error
    );
  expect(partial).toMatchObject({
    status: 503,
    code: 'FILE_OPERATION_PARTIAL',
    cause: value,
  });
  expect((partial as Error).message).toMatch(/^(null|undefined)；/);
});
