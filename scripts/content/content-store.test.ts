import { readdirSync } from 'node:fs';
import {
  mkdtemp,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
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
test('untitled flat creations use their UID and existing URLs remain stable when cleared', async () => {
  const { store } = await setup();
  const first = await store.save({ frontmatter: {}, markdown: 'Body' });
  expect(first.path).toBe(`${first.id}.mdx`);
  const named = await store.save({
    path: 'existing-public-url.mdx',
    frontmatter: { title: 'Before' },
    markdown: 'Keep',
  });
  const empty = await store.save({
    path: named.path,
    revision: named.revision,
    frontmatter: { title: '' },
  });
  expect(empty.path).toBe(named.path);
  expect(empty.id).toBe(named.id);
  expect(empty.markdown).toBe(named.markdown);
  expect(empty.frontmatter.title).toBeUndefined();
  // Listed, an id-named untitled note is 未命名筆記; a readable path stays.
  const listed = new Map((await store.list()).map((page) => [page.id, page]));
  expect(listed.get(first.id)?.title).toBe('未命名筆記');
  expect(listed.get(named.id)?.title).toBe('existing-public-url');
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
test('keeps untouched nullable metadata while explicit clearing remains distinct', async () => {
  const { store } = await setup();
  const first = await store.save({
    path: 'nullable.mdx',
    frontmatter: { title: 'Nullable', customNull: null, emptyCustom: '' },
    preserveEmptyFields: ['customNull', 'emptyCustom'],
    markdown: '<Unknown />',
  });
  expect(first.frontmatter.customNull).toBeNull();
  expect(first.frontmatter.emptyCustom).toBe('');
  const next = await store.save({
    path: first.path,
    revision: first.revision,
    frontmatter: { title: 'Edited' },
    markdown: first.markdown,
  });
  expect(next.frontmatter.customNull).toBeNull();
  expect(next.frontmatter.emptyCustom).toBe('');
  const cleared = await store.save({
    path: next.path,
    revision: next.revision,
    frontmatter: { customNull: null },
  });
  expect(Object.hasOwn(cleared.frontmatter, 'customNull')).toBe(false);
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

test('a page goes to the trash with its sub-pages and comes back with them', async () => {
  const { root, store } = await setup();
  const page = (name: string, parentId?: string) =>
    store.save({
      path: `${name}.mdx`,
      frontmatter: { title: name, ...(parentId ? { parentId } : {}) },
      markdown: name,
    });
  const top = await page('top');
  const child = await page('child', top.id);
  const grand = await page('grand', child.id);
  const other = await page('other', top.id);
  // Trashed on its own earlier: stays in the trash when top is restored.
  await store.trash(await store.read(other.path));
  const trashed = await store.trash(await store.read(top.path));
  expect(trashed.trashed.sort()).toEqual([top.id, child.id, grand.id].sort());
  const byPath = async (name: string) => store.read(`${name}.mdx`);
  expect((await byPath('grand')).frontmatter).toMatchObject({
    deletedWith: top.id,
    parentId: child.id,
  });
  await store.restore(await byPath('top'));
  for (const name of ['top', 'child', 'grand'])
    expect((await byPath(name)).frontmatter.deletedAt).toBeUndefined();
  expect((await byPath('grand')).frontmatter.deletedWith).toBeUndefined();
  expect((await byPath('other')).frontmatter.deletedAt).toBeTruthy();

  // Permanent deletion only from the trash, and with the trashed sub-pages.
  await expect(store.purge(await byPath('top'))).rejects.toMatchObject({
    status: 400,
  });
  await store.trash(await byPath('top'));
  expect(await store.purge(await byPath('top'))).toHaveLength(3);
  expect(readdirSync(root).filter((f) => f.endsWith('.mdx'))).toEqual([
    'other.mdx',
  ]);
  // Its parent is gone: restoring brings it back at the top level.
  const back = await store.restore(await byPath('other'));
  expect(back.frontmatter.parentId).toBeUndefined();
});

test('restoring uses the deletion group even after hierarchy changes', async () => {
  const { store } = await setup();
  const top = await store.save({
    path: 'top.mdx',
    frontmatter: { title: 'Top', workspaceId: 'personal' },
    markdown: '<Unknown>keep source</Unknown>',
  });
  const deleted = await store.trash(top);
  const grouped = await store.save({
    path: 'detached.mdx',
    frontmatter: {
      title: 'Detached',
      workspaceId: 'personal',
      deletedAt: '2026-11-08',
      deletedWith: top.id,
      custom: { keep: true },
    },
    markdown: 'detached body',
  });
  const foreign = await store.save({
    path: 'foreign.mdx',
    frontmatter: {
      title: 'Foreign',
      workspaceId: 'blog',
      deletedAt: '2026-11-08',
      deletedWith: top.id,
    },
    markdown: 'foreign body',
  });
  await store.restore(deleted);
  const restored = await store.read(grouped.path);
  expect(restored.frontmatter.deletedAt).toBeUndefined();
  expect(restored.frontmatter.deletedWith).toBeUndefined();
  expect(restored.frontmatter.published).toBe(false);
  expect(restored.frontmatter.custom).toEqual({ keep: true });
  expect(restored.markdown).toBe(grouped.markdown);
  expect((await store.read(foreign.path)).revision).toBe(foreign.revision);
});

test.each([
  'missing',
  'cycle',
])('restores old %s hierarchy without leaving a hidden group', async (kind) => {
  const { root, store } = await setup();
  const create = (name: string, parentId?: string) =>
    store.save({
      path: `${name}.mdx`,
      frontmatter: {
        title: name,
        workspaceId: 'personal',
        ...(parentId ? { parentId } : {}),
      },
      markdown: name,
    });
  const top = await create('top');
  const child = await create('child', top.id);
  const grand = await create('grand', child.id);
  const deleted = await store.trash(top);
  const filename = path.join(root, child.path);
  const raw = await readFile(filename, 'utf8');
  await writeFile(
    filename,
    raw.replace(
      `parentId: ${top.id}`,
      `parentId: ${kind === 'cycle' ? grand.id : 'missing-parent'}`
    )
  );
  await store.restore(deleted);
  const recoveredChild = await store.read(child.path);
  const recoveredGrand = await store.read(grand.path);
  expect(recoveredChild.frontmatter.deletedAt).toBeUndefined();
  expect(recoveredGrand.frontmatter.deletedAt).toBeUndefined();
  expect(recoveredChild.frontmatter.parentId).toBeUndefined();
  expect(recoveredGrand.frontmatter.parentId).toBe(child.id);
  expect(recoveredChild.markdown).toBe(child.markdown);
  expect(recoveredGrand.markdown).toBe(grand.markdown);
});

test('purging a deletion group cannot remove another workspace or a live page', async () => {
  const { store } = await setup();
  const root = await store.save({
    path: 'root.mdx',
    frontmatter: { title: 'Root', workspaceId: 'personal' },
    markdown: 'root',
  });
  const deleted = await store.trash(root);
  const local = await store.save({
    path: 'local.mdx',
    frontmatter: {
      title: 'Local',
      workspaceId: 'personal',
      deletedAt: '2026-11-08',
      deletedWith: root.id,
    },
    markdown: 'local',
  });
  const cross = await store.save({
    path: 'cross.mdx',
    frontmatter: {
      title: 'Cross',
      workspaceId: 'blog',
      deletedAt: '2026-11-08',
      deletedWith: root.id,
    },
    markdown: 'cross',
  });
  const live = await store.save({
    path: 'live.mdx',
    frontmatter: {
      title: 'Live',
      workspaceId: 'personal',
      deletedWith: root.id,
    },
    markdown: 'live',
  });
  expect((await store.purge(deleted)).sort()).toEqual(
    [root.id, local.id].sort()
  );
  expect((await store.read(cross.path)).markdown).toBe('cross');
  expect((await store.read(live.path)).markdown).toBe('live');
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
  const old = new Date('2016-06-23T00:00:00Z');
  await utimes(path.join(root, moved.path), old, old);
  const nested = await store.move({
    ...moved,
    targetPath: a.path,
    targetRevision: a.revision,
    placement: 'inside',
  });
  expect(nested.frontmatter.parentId).toBe(a.id);
  // A move rearranges the tree; it is not an edit.
  expect((await stat(path.join(root, nested.path))).mtime).toEqual(old);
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
  const fileInfo = await stat(path.join(root, 'a.mdx'));
  const listedA = first.find((page) => page.path === 'a.mdx');
  expect(listedA?.createdAt).toBe(fileInfo.birthtime.toISOString());
  expect(listedA?.modifiedAt).toBe(fileInfo.mtime.toISOString());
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
