import fs from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { titleFileName } from './note-paths.mjs';

let root: string, store: ReturnType<typeof createContentStore>;
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'workspace-paths-'))
  );
  await writeFile(
    path.join(root, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  store = createContentStore(root);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const create = (
  title: string,
  workspaceId = 'personal',
  markdown = 'Body **unchanged**.\n'
) => store.save({ frontmatter: { title, workspaceId }, markdown });
it('uses workspace directories and title filenames, safely handling duplicate names', async () => {
  const one = await create('中文 Note'),
    two = await create('中文 Note'),
    other = await create('中文 Note', 'blog');
  expect(one.path).toBe('personal/中文-note.mdx');
  expect(two.path).toBe('personal/中文-note-2.mdx');
  expect(other.path).toBe('blog/中文-note.mdx');
  expect((await store.list()).map((page) => page.workspaceId).sort()).toEqual([
    'blog',
    'personal',
    'personal',
  ]);
  expect(titleFileName('../ unsafe : name ?')).toBe('unsafe-name');
  expect(
    Buffer.byteLength(titleFileName('長'.repeat(200)))
  ).toBeLessThanOrEqual(180);
  await expect(
    store.save({ path: '../outside.mdx', frontmatter: { title: 'Escape' } })
  ).rejects.toMatchObject({ status: 400 });
});
it('renames on title change, keeping IDs, body, unknown metadata, hierarchy and old URL aliases', async () => {
  const first = await create('First'),
    child = await store.save({
      frontmatter: {
        title: 'Child',
        parentId: first.id,
        workspaceId: 'personal',
      },
    });
  const next = await store.save({
    path: first.path,
    revision: first.revision,
    frontmatter: { title: 'Renamed', custom: { keep: true } },
    markdown: first.markdown,
  });
  expect(next.path).toBe('personal/renamed.mdx');
  expect(next.id).toBe(first.id);
  expect(next.markdown).toBe(first.markdown);
  expect(next.frontmatter.custom).toEqual({ keep: true });
  expect(fs.existsSync(path.join(root, first.path))).toBe(false);
  expect((await store.read(first.path)).path).toBe(next.path);
  expect((await store.read(child.path)).frontmatter.parentId).toBe(first.id);
  const again = await store.save({
    path: next.path,
    revision: next.revision,
    frontmatter: { title: 'First' },
    markdown: next.markdown,
  });
  expect(again.path).toBe(first.path);
  expect((await store.read(next.path)).id).toBe(first.id);
  expect(
    (await store.list()).filter((page) => page.id === first.id)
  ).toHaveLength(1);
});
it('reserves historical paths, preserves attachments on rename and copies them on workspace transfer', async () => {
  const note = await create('Original');
  await mkdir(path.join(root, 'personal/Original'));
  await writeFile(path.join(root, 'personal/Original/image.svg'), '<svg />');
  const body = '![diagram](Original/image.svg)\n\n[Other](page:stable-id)\n';
  const withImage = await store.save({
    path: note.path,
    revision: note.revision,
    frontmatter: { title: 'Original' },
    markdown: body,
  });
  const renamed = await store.save({
    path: withImage.path,
    revision: withImage.revision,
    frontmatter: { title: 'New title' },
    markdown: withImage.markdown,
  });
  const duplicate = await create('Original');
  expect(duplicate.path).toBe('personal/original-2.mdx');
  const moved = await store.transfer({
    path: renamed.path,
    revision: renamed.revision,
    workspaceId: 'blog',
  });
  expect(moved.path).toBe('blog/new-title.mdx');
  expect(moved.id).toBe(note.id);
  expect(moved.markdown).toBe(withImage.markdown);
  expect(
    await readFile(path.join(root, 'blog/Original/image.svg'), 'utf8')
  ).toBe('<svg />');
  expect((await store.read(note.path)).path).toBe(moved.path);
  expect((await store.read(renamed.path)).path).toBe(moved.path);
});
it('refuses stale edits, conflicting attachments and symlink destinations', async () => {
  const first = await create('Title');
  await writeFile(
    path.join(root, first.path),
    (await readFile(path.join(root, first.path), 'utf8')).replace(
      'Title',
      'External'
    )
  );
  await expect(
    store.save({
      path: first.path,
      revision: first.revision,
      frontmatter: { title: 'New' },
    })
  ).rejects.toMatchObject({ status: 409 });
  const current = await store.read(first.path);
  await fs.promises.symlink(root, path.join(root, 'blog'));
  await expect(
    store.transfer({
      path: current.path,
      revision: current.revision,
      workspaceId: 'blog',
    })
  ).rejects.toMatchObject({ status: 400 });
  expect((await store.read(first.path)).id).toBe(first.id);
});
