import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';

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
