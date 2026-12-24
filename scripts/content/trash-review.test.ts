import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { reviewedTrashTarget } from '../../src/lib/trash-review';
import { createContentStore } from './content-store.mjs';
import { stringifyNote } from './note-paths.mjs';
import { createTrashOperations } from './trash-operations.mjs';
import { createTrashReview } from './trash-review.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'trash-review-'))
  );
  roots.push(root);
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const store = createContentStore(pages);
  const entries: Record<string, { snapshot: string }> = {};
  const publications = {
    manifest: async () => ({ entries: structuredClone(entries) }),
    withdraw: async (id: string) => {
      delete entries[id];
    },
  };
  const review = createTrashReview({ store, publications });
  const operations = createTrashOperations({ store, publications });
  const create = (title: string, parentId?: string) =>
    store.save({
      frontmatter: { title, parentId, workspaceId: 'personal' },
      markdown: 'PRIVATE BODY',
    });
  const parent = await create('parent');
  const child = await create('child', parent.id);
  return { root, store, entries, review, operations, create, parent, child };
}
test('review lists the actual subtree, original location and selected snapshots without body text', async () => {
  const f = await setup();
  f.entries[f.child.id] = { snapshot: 'selected' };
  const review = await f.review.prepare({ kind: 'move', targets: [f.parent] });
  expect(review.groups[0].pages.map((page) => page.id)).toEqual([
    f.parent.id,
    f.child.id,
  ]);
  expect(review.groups[0].pages[1]).toMatchObject({
    parentTitle: 'parent',
    snapshot: 'selected',
  });
  expect(JSON.stringify(review)).not.toContain('PRIVATE BODY');
  await f.review.guard('move', reviewedTrashTarget(review.groups[0]));
});
test('child edits, additions and publication changes invalidate review before mutation', async () => {
  const f = await setup();
  const review = await f.review.prepare({ kind: 'move', targets: [f.parent] });
  const target = reviewedTrashTarget(review.groups[0]);
  f.entries[f.child.id] = { snapshot: 'new' };
  await expect(f.review.guard('move', target)).rejects.toMatchObject({
    status: 409,
  });
  delete f.entries[f.child.id];
  await f.create('new child', f.parent.id);
  await expect(f.review.guard('move', target)).rejects.toMatchObject({
    status: 409,
  });
  const fresh = await f.review.prepare({ kind: 'move', targets: [f.parent] });
  await f.store.save({
    path: f.child.path,
    revision: f.child.revision,
    frontmatter: {},
    markdown: 'New body',
  });
  await expect(
    f.review.guard('move', reviewedTrashTarget(fresh.groups[0]))
  ).rejects.toMatchObject({ status: 409 });
  expect((await f.store.read(f.parent.path)).frontmatter.deletedAt).toBeFalsy();
});
test('file write guards also reject a child added after the API review check', async () => {
  const f = await setup();
  const review = await f.review.prepare({ kind: 'move', targets: [f.parent] });
  const target = reviewedTrashTarget(review.groups[0]);
  await f.review.guard('move', target);
  await f.create('late child', f.parent.id);
  await expect(f.operations.move(target)).rejects.toMatchObject({
    status: 409,
  });
  expect((await f.store.read(f.parent.path)).frontmatter.deletedAt).toBeFalsy();
  expect((await f.store.read(f.child.path)).frontmatter.deletedAt).toBeFalsy();
});
test('a publication changed after local trash is retained and reported as a separate failed phase', async () => {
  const f = await setup();
  const review = await f.review.prepare({ kind: 'move', targets: [f.parent] });
  const target = reviewedTrashTarget(review.groups[0]);
  await f.review.guard('move', target);
  f.entries[f.child.id] = { snapshot: 'later selection' };
  const result = await f.operations.move(target);
  expect(result.ok).toBe(false);
  expect(result.localComplete).toBe(true);
  expect(result.publicationWithdrawal.failed[0]).toMatchObject({
    id: f.child.id,
    status: 409,
  });
  expect(f.entries[f.child.id].snapshot).toBe('later selection');
});
test('purge keeps every file when reviewed child revisions become stale', async () => {
  const f = await setup();
  const parent = await f.store.trash(f.parent);
  const review = await f.review.prepare({ kind: 'purge', targets: [parent] });
  const target = reviewedTrashTarget(review.groups[0]);
  const child = await f.store.read(f.child.path);
  await writeFile(
    path.join(f.root, 'pages', child.path),
    stringifyNote('Changed in trash', child.frontmatter)
  );
  const result = await f.operations.purge(target);
  expect(result.ok).toBe(false);
  expect((await f.store.read(parent.path)).id).toBe(parent.id);
  expect((await f.store.read(child.path)).id).toBe(child.id);
});

test('an already missing purge target can finish review without rebuilding or withdrawing an unreviewed publication', async () => {
  const f = await setup();
  const parent = await f.store.trash(f.parent);
  await unlink(path.join(f.root, 'pages', parent.path));
  const review = await f.review.prepare({
    kind: 'purge',
    targets: [parent],
    workspaceId: 'personal',
  });
  expect(review.groups[0].missing).toBe(true);
  await f.review.guard(
    'purge',
    reviewedTrashTarget(review.groups[0]),
    'personal'
  );
  expect(
    (
      await f.operations.purge(
        reviewedTrashTarget(review.groups[0]),
        'personal'
      )
    ).state
  ).toBe('absent');
  f.entries[parent.id] = { snapshot: 'selected after deletion' };
  await expect(
    f.review.prepare({
      kind: 'purge',
      targets: [parent],
      workspaceId: 'personal',
    })
  ).rejects.toThrow('仍有選定公開快照');
});
