import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { comparePages } from './page-position.mjs';

const roots: string[] = [];
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'blog-store-'));
  roots.push(root);
  return { root, store: createContentStore(root) };
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
test('new MDX is private, stable and preserves unknown fields and body', async () => {
  const { store } = await setup();
  const body = '<Tabs>\nhello\n</Tabs>\n';
  const first = await store.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note', custom: { a: 1 } },
    markdown: body,
  });
  expect(first.frontmatter.published).toBe(false);
  const next = await store.save({
    path: first.path,
    revision: first.revision,
    frontmatter: { title: 'Renamed' },
    markdown: body,
  });
  expect(next.id).toBe(first.id);
  expect(next.frontmatter.custom).toEqual({ a: 1 });
  expect(next.markdown.trim()).toBe(body.trim());
});
test('rejects stale revisions, duplicate creates and escaping paths', async () => {
  const { root, store } = await setup();
  const first = await store.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note' },
    markdown: 'old',
  });
  await writeFile(
    path.join(root, first.path),
    '---\ntitle: External\n---\nexternal\n'
  );
  await expect(
    store.save({ ...first, markdown: 'overwrite' })
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    store.save({ path: first.path, frontmatter: { title: 'duplicate' } })
  ).rejects.toMatchObject({ status: 409 });
  expect(await readFile(path.join(root, first.path), 'utf8')).toContain(
    'external'
  );
  await expect(store.read('../escape.mdx')).rejects.toMatchObject({
    status: 400,
  });
});
test('serializes concurrent saves so only one revision wins', async () => {
  const { store } = await setup();
  const first = await store.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note' },
    markdown: 'old',
  });
  const results = await Promise.allSettled([
    store.save({ ...first, markdown: 'one' }),
    store.save({ ...first, markdown: 'two' }),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled')
  ).toHaveLength(1);
});

test('stable legacy IDs survive editing and hierarchy rejects cycles', async () => {
  const { root, store } = await setup();
  await writeFile(path.join(root, 'old.mdx'), '---\ntitle: Old\n---\nbody');
  const old = await store.read('old.mdx');
  const saved = await store.save({ ...old, frontmatter: { title: 'Renamed' } });
  expect(saved.id).toBe(old.id);
  const child = await store.save({
    path: 'child.mdx',
    frontmatter: { title: 'Child', parentId: saved.id },
  });
  await expect(
    store.save({ ...saved, frontmatter: { parentId: child.id } })
  ).rejects.toMatchObject({ status: 400 });
});

test('trash preserves body and restore stays private', async () => {
  const { store } = await setup();
  const post = await store.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note', published: true },
    markdown: 'keep me',
  });
  const deleted = await store.trash(post);
  expect(deleted.frontmatter.deletedAt).toBeTruthy();
  expect(deleted.frontmatter.published).toBe(false);
  const restored = await store.restore(deleted);
  expect(restored.frontmatter.deletedAt).toBeUndefined();
  expect(restored.frontmatter.published).toBe(false);
  expect(restored.id).toBe(post.id);
  expect(restored.markdown).toContain('keep me');
});

test('moves only one file while preserving content, identity and exact sibling order', async () => {
  const { root, store } = await setup();
  const create = (name: string) =>
    store.save({
      path: `${name}.mdx`,
      frontmatter: {
        title: name,
        position: name === 'a' ? '4' : name === 'b' ? '8' : 'c',
      },
      markdown: `body ${name}`,
    });
  const a = await create('a'),
    b = await create('b'),
    c = await create('c');
  const unchanged = await readFile(path.join(root, b.path), 'utf8');
  const moved = await store.move({
    ...c,
    targetPath: b.path,
    targetRevision: b.revision,
    placement: 'before',
  });
  expect((await store.list()).sort(comparePages).map((p: any) => p.id)).toEqual(
    [a.id, c.id, b.id]
  );
  expect(moved.id).toBe(c.id);
  expect(moved.previewUrl).toBe(c.previewUrl);
  expect(moved.markdown).toBe(c.markdown);
  expect(await readFile(path.join(root, b.path), 'utf8')).toBe(unchanged);
  const nested = await store.move({
    ...moved,
    targetPath: a.path,
    targetRevision: a.revision,
    placement: 'inside',
  });
  expect(nested.frontmatter.parentId).toBe(a.id);
  await expect(
    store.move({
      ...a,
      targetPath: nested.path,
      targetRevision: nested.revision,
      placement: 'inside',
    })
  ).rejects.toMatchObject({ status: 400 });
  const restored = await store.move({ ...nested, placement: 'root' });
  expect(restored.frontmatter.parentId).toBeUndefined();
  await expect(store.move({ ...c, placement: 'root' })).rejects.toMatchObject({
    status: 409,
  });
  await expect(
    store.move({
      ...restored,
      targetPath: b.path,
      targetRevision: 'stale',
      placement: 'after',
    })
  ).rejects.toMatchObject({ status: 409 });
});

test('listing reuses unchanged files but always sees edits on disk', async () => {
  const { root, store } = await setup();
  await writeFile(path.join(root, 'a.mdx'), '---\ntitle: A\n---\nOne\n');
  await writeFile(path.join(root, 'b.mdx'), '---\ntitle: B\n---\nTwo\n');
  const first = await store.list();
  expect(first.map((page) => page.title).sort()).toEqual(['A', 'B']);
  // Callers get copies; changing one never leaks into the next listing.
  first[0].title = 'mutated';
  expect((await store.list()).map((page) => page.title).sort()).toEqual([
    'A',
    'B',
  ]);
  // Same size, written outside the app: still picked up.
  await writeFile(path.join(root, 'a.mdx'), '---\ntitle: C\n---\nOne\n');
  await rm(path.join(root, 'b.mdx'));
  const next = await store.list();
  expect(next.map((page) => [page.title, page.markdown])).toEqual([
    ['C', 'One\n'],
  ]);
});
