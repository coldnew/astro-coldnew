import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { ContentError } from './content-errors.mjs';
import { createContentStore } from './content-store.mjs';
import { stringifyNote } from './note-paths.mjs';
import { createTrashOperations } from './trash-operations.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'trash-operations-'));
  roots.push(root);
  const store = createContentStore(root);
  const entries: Record<string, { snapshot: string }> = {};
  const failed = new Set<string>();
  const publications = {
    async manifest() {
      return { entries: structuredClone(entries) };
    },
    async withdraw(id: string, snapshot: string) {
      if (failed.has(id))
        throw new ContentError('Fixture withdrawal unavailable', 503);
      expect(entries[id].snapshot).toBe(snapshot);
      delete entries[id];
    },
  };
  const create = (name: string, parentId?: string, workspaceId = 'personal') =>
    store.save({
      path: `${name}.mdx`,
      frontmatter: {
        title: name,
        workspaceId,
        ...(parentId ? { parentId } : {}),
        custom: 'preserve',
      },
      markdown: `Body ${name}`,
    });
  return {
    root,
    store,
    entries,
    failed,
    create,
    operations: createTrashOperations({ store, publications }),
  };
}
test('a withdrawn-snapshot failure does not hide local completion and an idempotent retry finishes withdrawal', async () => {
  const { store, entries, failed, create, operations } = await setup();
  const parent = await create('parent'),
    child = await create('child', parent.id);
  entries[parent.id] = { snapshot: 'parent' };
  entries[child.id] = { snapshot: 'child' };
  failed.add(parent.id);
  const result = await operations.move(parent);
  expect(result.ok).toBe(false);
  expect(result.localComplete).toBe(true);
  expect(result.trashed).toBe(2);
  expect(result.post.frontmatter.deletedAt).toBeTruthy();
  expect(result.publicationWithdrawal.withdrawn).toEqual([child.id]);
  expect(entries[parent.id]).toBeDefined();
  expect(entries[child.id]).toBeUndefined();
  failed.clear();
  const retried = await operations.move(result.post);
  expect(retried.ok).toBe(true);
  expect(retried.trashed).toBe(2);
  expect(entries[parent.id]).toBeUndefined();
  const saved = await store.read(parent.path);
  expect(saved.markdown).toBe('Body parent');
  expect(saved.frontmatter.custom).toBe('preserve');
});
test('batch deletion continues past conflicts and retries only reviewed targets in the correct workspace', async () => {
  const { store, create, operations } = await setup();
  const first = await store.trash(await create('first')),
    stale = await store.trash(await create('stale')),
    last = await store.trash(await create('last'));
  const foreign = await store.trash(await create('foreign', undefined, 'blog'));
  const changed = await store.save({
    ...stale,
    markdown: 'Changed externally',
  });
  const unreviewed = await store.trash(await create('unreviewed'));
  const report = await operations.empty({
    workspaceId: 'personal',
    targets: [first, stale, last, foreign],
  });
  expect(report.ok).toBe(false);
  expect(report.purged).toBe(2);
  expect(report.results.map((item) => item.ok)).toEqual([
    true,
    false,
    true,
    false,
  ]);
  expect((await store.read(stale.path)).markdown).toBe('Changed externally');
  expect((await store.read(foreign.path)).id).toBe(foreign.id);
  const retry = await operations.empty({
    workspaceId: 'personal',
    targets: [changed],
  });
  expect(retry.ok).toBe(true);
  expect(retry.purged).toBe(1);
  expect((await store.read(unreviewed.path)).id).toBe(unreviewed.id);
  expect(
    (await operations.empty({ workspaceId: 'personal', targets: [] })).purged
  ).toBe(0);
});
test('partial filesystem deletion reports removed IDs and can recover remaining children after the root is gone', async () => {
  const { root, store, create, operations } = await setup();
  const parent = await create('parent'),
    child = await create('child', parent.id);
  const trashed = await store.trash(parent);
  const original = store.purge;
  store.purge = async () => {
    await unlink(path.join(root, parent.path));
    throw new ContentError('Fixture disk failure', 503);
  };
  const report = await operations.empty({
    workspaceId: 'personal',
    targets: [trashed],
  });
  expect(report.ok).toBe(false);
  expect(report.purged).toBe(1);
  expect(report.results[0].state).toBe('partial');
  expect(report.results[0].retryTargets.map((item) => item.id)).toEqual([
    child.id,
  ]);
  store.purge = original;
  const retry = await operations.empty({
    workspaceId: 'personal',
    targets: report.results[0].retryTargets,
  });
  expect(retry.ok).toBe(true);
  expect(retry.purged).toBe(1);
  await expect(readFile(path.join(root, child.path))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});
test('permanent deletion waits for public withdrawal and always retains attachments', async () => {
  const { root, store, entries, failed, create, operations } = await setup();
  const page = await store.trash(await create('published'));
  await writeFile(path.join(root, 'asset.png'), 'keep attachment');
  entries[page.id] = { snapshot: 'selected' };
  failed.add(page.id);
  const refused = await operations.purge(page, 'personal');
  expect(refused.state).toBe('withdrawal-failed');
  expect(refused.purgedIds).toEqual([]);
  expect(await readFile(path.join(root, page.path), 'utf8')).toContain(
    'Body published'
  );
  failed.clear();
  expect((await operations.purge(page, 'personal')).state).toBe('deleted');
  expect(await readFile(path.join(root, 'asset.png'), 'utf8')).toBe(
    'keep attachment'
  );
});
test('a partial move keeps the root publication active and a retry finishes the original group', async () => {
  const { store, entries, create, operations } = await setup();
  const parent = await create('parent'),
    child = await create('child', parent.id);
  entries[parent.id] = { snapshot: 'parent' };
  entries[child.id] = { snapshot: 'child' };
  const original = store.trash;
  store.trash = async () => {
    const moved = await original(child);
    await store.save({ ...moved, frontmatter: { deletedWith: parent.id } });
    throw new ContentError('Fixture interrupted move', 503);
  };
  const report = await operations.move(parent);
  expect(report.localComplete).toBe(false);
  expect(report.localIds).toEqual([child.id]);
  expect(entries[parent.id]).toBeDefined();
  expect(entries[child.id]).toBeUndefined();
  store.trash = original;
  const retry = await operations.move(report.post);
  expect(retry.ok).toBe(true);
  expect(retry.trashed).toBe(2);
  expect(entries[parent.id]).toBeUndefined();
});
test('conflicting duplicate references fail before any deletion and missing files are reported separately', async () => {
  const { store, create, operations } = await setup();
  const page = await store.trash(await create('page'));
  await expect(
    operations.empty({
      workspaceId: 'personal',
      targets: [page, { ...page, revision: 'other' }],
    })
  ).rejects.toThrow('重複頁面');
  await expect(
    operations.empty({ workspaceId: 'personal', targets: null as never })
  ).rejects.toThrow('無效的回收項目');
  expect((await store.read(page.path)).id).toBe(page.id);
  await store.purge(page);
  const missing = await operations.empty({
    workspaceId: 'personal',
    targets: [page],
  });
  expect(missing.ok).toBe(true);
  expect(missing.purged).toBe(0);
  expect(missing.results[0].state).toBe('absent');
});

test('moving a legacy cross-workspace child reference to trash keeps the foreign page live', async () => {
  const { root, store, create, operations } = await setup();
  const parent = await create('owner');
  const foreign = await create('foreign child', undefined, 'blog');
  const file = path.join(root, foreign.path);
  await writeFile(
    file,
    stringifyNote(foreign.markdown, {
      ...foreign.frontmatter,
      parentId: parent.id,
    })
  );
  expect((await store.read(foreign.path)).frontmatter.parentId).toBe(parent.id);
  const bridged = await create('legacy bridged grandchild');
  await writeFile(
    path.join(root, bridged.path),
    stringifyNote(bridged.markdown, {
      ...bridged.frontmatter,
      parentId: foreign.id,
    })
  );
  await operations.move(parent);
  expect((await store.read(bridged.path)).frontmatter.deletedAt).toBeFalsy();
  expect((await store.read(foreign.path)).frontmatter.deletedAt).toBeFalsy();
  expect((await store.read(parent.path)).frontmatter.deletedAt).toBeTruthy();
});
