import fs from 'node:fs';
import {
  chmod,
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
import { createContentStore } from '../content/content-store.mjs';
import { titleFileName } from '../content/note-paths.mjs';

let root: string,
  directory: string,
  store: ReturnType<typeof createContentStore>;
beforeEach(async () => {
  directory = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'workspace-paths-'))
  );
  root = path.join(directory, 'pages');
  await mkdir(root);
  await writeFile(
    path.join(root, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  store = createContentStore(root);
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const create = (
  title: string,
  workspaceId = 'personal',
  markdown = 'Body **unchanged**.\n'
) => store.save({ frontmatter: { title, workspaceId }, markdown });
it('uses the same UID while clearing, saving and restoring a title', async () => {
  const first = await create(
    'Before',
    'personal',
    '<Unknown keep={{ value: true }} />\n'
  );
  const empty = await store.save({
    path: first.path,
    revision: first.revision,
    frontmatter: { title: '' },
    markdown: first.markdown,
  });
  expect(empty.path).toBe(`personal/${first.id}.mdx`);
  expect(empty.id).toBe(first.id);
  expect(empty.frontmatter.title).toBeUndefined();
  const again = await store.save({
    path: empty.path,
    revision: empty.revision,
    frontmatter: {},
    markdown: empty.markdown,
  });
  expect(again.path).toBe(empty.path);
  expect(again.id).toBe(first.id);
  const restored = await store.save({
    path: again.path,
    revision: again.revision,
    frontmatter: { title: 'After' },
    markdown: again.markdown,
  });
  expect(restored.path).toBe('personal/after.mdx');
  expect(restored.id).toBe(first.id);
  expect(restored.markdown).toBe(first.markdown);
  expect((await store.read(first.path)).id).toBe(first.id);
  expect((await store.read(empty.path)).id).toBe(first.id);
  expect(await store.list()).toHaveLength(1);
});
it('gives untitled creations and batches distinct stable UID filenames', async () => {
  const first = await store.save({
    frontmatter: { workspaceId: 'personal' },
    markdown: 'one',
  });
  const second = await create('   ');
  expect(first.path).toBe(`personal/${first.id}.mdx`);
  expect(second.path).toBe(`personal/${second.id}.mdx`);
  const batch = await store.createMany([
    { frontmatter: { workspaceId: 'personal', title: '' }, markdown: 'a' },
    { frontmatter: { workspaceId: 'personal' }, markdown: 'b' },
  ]);
  for (const page of batch) expect(page.path).toBe(`personal/${page.id}.mdx`);
  expect(
    new Set([first.id, second.id, ...batch.map((page) => page.id)]).size
  ).toBe(4);
  await expect(
    store.save({ frontmatter: { title: 123 } })
  ).rejects.toMatchObject({ status: 400 });
});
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
it('keeps page icon and cover, and copies the cover on workspace transfer', async () => {
  const note = await create('Decorated');
  await mkdir(path.join(root, 'personal/Decorated'));
  await writeFile(path.join(root, 'personal/Decorated/cover.svg'), '<svg />');
  const saved = await store.save({
    path: note.path,
    revision: note.revision,
    frontmatter: {
      title: 'Decorated',
      icon: '📘',
      cover: 'Decorated/cover.svg',
    },
    markdown: 'Body\n',
  });
  const summary = (await store.list()).find((page) => page.id === note.id);
  expect(summary).toMatchObject({ icon: '📘', cover: 'Decorated/cover.svg' });
  // An edit that does not mention the fields keeps them.
  const edited = await store.save({
    path: saved.path,
    revision: saved.revision,
    frontmatter: { title: 'Decorated' },
    markdown: 'Edited\n',
  });
  expect(edited.frontmatter).toMatchObject({ icon: '📘' });
  const moved = await store.transfer({
    path: edited.path,
    revision: edited.revision,
    workspaceId: 'blog',
  });
  expect(moved.frontmatter.cover).toBe('Decorated/cover.svg');
  expect(
    await readFile(path.join(root, 'blog/Decorated/cover.svg'), 'utf8')
  ).toBe('<svg />');
  // Clearing is explicit.
  const cleared = await store.save({
    path: moved.path,
    revision: moved.revision,
    frontmatter: { icon: null, cover: null },
    markdown: moved.markdown,
  });
  expect(cleared.frontmatter).not.toHaveProperty('icon');
  expect(cleared.frontmatter).not.toHaveProperty('cover');
});

it('reports partial attachment preparation, preserves the source, and resumes with verified copies after restart', async () => {
  const body =
    '![first](assets/first.svg)\n\n![second](assets/second.svg)\n\nUnknown **body** 中文🙂.';
  const note = await create('Transfer failure', 'personal', body);
  await mkdir(path.join(root, 'personal/assets'));
  await mkdir(path.join(root, 'blog/assets'), { recursive: true });
  await writeFile(
    path.join(root, 'personal/assets/first.svg'),
    '<svg>first</svg>'
  );
  await writeFile(
    path.join(root, 'personal/assets/second.svg'),
    '<svg>second</svg>'
  );
  // Fail on the second target with a real filesystem conflict after the first
  // complete copy. Do not simulate a transaction by deleting completed copies.
  await writeFile(
    path.join(root, 'blog/assets/second.svg'),
    'different target'
  );
  const payload = {
    path: note.path,
    revision: note.revision,
    workspaceId: 'blog',
  };
  await expect(store.transfer(payload)).rejects.toMatchObject({
    status: 409,
    code: 'ATTACHMENT_TRANSFER_INCOMPLETE',
    message: expect.stringContaining('原工作區'),
  });
  expect((await store.read(note.path)).revision).toBe(note.revision);
  expect((await store.read(note.path)).markdown).toBe(body);
  expect(await readFile(path.join(root, 'blog/assets/first.svg'), 'utf8')).toBe(
    '<svg>first</svg>'
  );
  expect(
    await readFile(path.join(root, 'blog/assets/second.svg'), 'utf8')
  ).toBe('different target');
  expect(fs.existsSync(path.join(root, 'blog/transfer-failure.mdx'))).toBe(
    false
  );
  expect(fs.existsSync(path.join(root, '.move.json'))).toBe(false);
  await fs.promises.unlink(path.join(root, 'blog/assets/second.svg'));
  const restarted = createContentStore(root);
  const moved = await restarted.transfer(payload);
  expect(moved.id).toBe(note.id);
  expect(moved.markdown).toBe(body);
  expect(moved.workspaceId).toBe('blog');
  expect(
    await readFile(path.join(root, 'blog/assets/second.svg'), 'utf8')
  ).toBe('<svg>second</svg>');
  expect((await restarted.read(note.path)).id).toBe(note.id);
});

it('keeps source and target bytes unchanged when attachment preparation hits an actual read-only directory', async () => {
  const note = await create(
    'Read only copy',
    'personal',
    '![image](assets/image.svg)'
  );
  await mkdir(path.join(root, 'personal/assets'));
  await writeFile(
    path.join(root, 'personal/assets/image.svg'),
    '<svg>source</svg>'
  );
  const destination = path.join(root, 'blog/assets');
  await mkdir(destination, { recursive: true });
  await chmod(destination, 0o555);
  try {
    await expect(
      store.transfer({
        path: note.path,
        revision: note.revision,
        workspaceId: 'blog',
      })
    ).rejects.toMatchObject({ code: 'ATTACHMENT_TRANSFER_INCOMPLETE' });
    expect((await store.read(note.path)).revision).toBe(note.revision);
    expect(await fs.promises.readdir(destination)).toEqual([]);
  } finally {
    await chmod(destination, 0o755);
  }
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

it('recovers interrupted moves before and after the redirect commit point', async () => {
  const note = await create('Original');
  const target = 'personal/renamed.mdx';
  await fs.promises.copyFile(
    path.join(root, note.path),
    path.join(root, target)
  );
  const journal = {
    version: 1,
    id: note.id,
    from: note.path,
    to: target,
    revision: note.revision,
  };
  await writeFile(path.join(root, '.move.json'), JSON.stringify(journal));
  expect((await store.list()).map((p) => p.path)).toEqual([note.path]);
  expect(fs.existsSync(path.join(root, target))).toBe(false);
  expect(fs.existsSync(path.join(directory, 'backups'))).toBe(true);
  await fs.promises.copyFile(
    path.join(root, note.path),
    path.join(root, target)
  );
  const flat = createContentStore(root, { workspaceLayout: false });
  await flat.save({
    path: target,
    revision: note.revision,
    frontmatter: { title: 'Renamed' },
    markdown: note.markdown,
  });
  await writeFile(
    path.join(root, '.paths.json'),
    JSON.stringify({
      version: 1,
      redirects: { [note.path]: { id: note.id, target } },
    })
  );
  await writeFile(path.join(root, '.move.json'), JSON.stringify(journal));
  expect((await store.read(note.path)).path).toBe(target);
  expect(fs.existsSync(path.join(root, note.path))).toBe(false);
  expect((await store.list()).map((p) => p.id)).toEqual([note.id]);
});
it('preserves a source changed externally during interrupted move recovery', async () => {
  const note = await create('Original'),
    target = 'personal/renamed.mdx';
  await fs.promises.copyFile(
    path.join(root, note.path),
    path.join(root, target)
  );
  await writeFile(
    path.join(root, '.paths.json'),
    JSON.stringify({
      version: 1,
      redirects: { [note.path]: { id: note.id, target } },
    })
  );
  await writeFile(
    path.join(root, '.move.json'),
    JSON.stringify({
      version: 1,
      id: note.id,
      from: note.path,
      to: target,
      revision: note.revision,
    })
  );
  await writeFile(
    path.join(root, note.path),
    (await readFile(path.join(root, note.path), 'utf8')).replace(
      'unchanged',
      'externally changed'
    )
  );
  await expect(store.list()).rejects.toMatchObject({ status: 409 });
  expect(fs.existsSync(path.join(root, target))).toBe(true);
  expect(await readFile(path.join(root, note.path), 'utf8')).toContain(
    'externally changed'
  );
});
it('keeps exact Markdown bytes without a final newline through title renames', async () => {
  const markdown = 'No final newline **kept**.';
  const note = await create('Before', 'personal', markdown);
  const renamed = await store.save({
    path: note.path,
    revision: note.revision,
    frontmatter: { title: 'After' },
    markdown,
  });
  expect(renamed.markdown).toBe(markdown);
});

it('keeps the only surviving file if an interrupted move has lost its source', async () => {
  const note = await create('Original'),
    target = 'personal/renamed.mdx';
  await fs.promises.rename(path.join(root, note.path), path.join(root, target));
  await writeFile(
    path.join(root, '.move.json'),
    JSON.stringify({
      version: 1,
      id: note.id,
      from: note.path,
      to: target,
      revision: note.revision,
    })
  );
  await expect(store.list()).rejects.toMatchObject({ status: 409 });
  expect(await readFile(path.join(root, target), 'utf8')).toContain(
    'Body **unchanged**.'
  );
  expect(titleFileName('100% # Income')).toBe('100-income');
});

it('serializes separate store instances during a title rename and publication-style read', async () => {
  const note = await create('Original'),
    peer = createContentStore(root);
  const [saved, read] = await Promise.all([
    store.save({
      path: note.path,
      revision: note.revision,
      frontmatter: { title: 'Renamed' },
      markdown: note.markdown,
    }),
    peer.read(note.path),
  ]);
  expect(read.id).toBe(note.id);
  expect(read.path).toBe(saved.path);
  expect(
    (await peer.list()).filter((page) => page.id === note.id)
  ).toHaveLength(1);
});
it('creates many pages under one listing with distinct title paths', async () => {
  const parent = await create('資料庫');
  await create('Row');
  const rows = await store.createMany([
    { frontmatter: { title: 'Row', parentId: parent.id }, markdown: '' },
    { frontmatter: { title: 'Row', parentId: parent.id }, markdown: '' },
    { frontmatter: { title: '其他', parentId: parent.id }, markdown: '' },
  ]);
  expect(rows.map((row) => row.path)).toEqual([
    'personal/row-2.mdx',
    'personal/row-3.mdx',
    'personal/其他.mdx',
  ]);
  expect(rows.every((row) => row.frontmatter.parentId === parent.id)).toBe(
    true
  );
  expect((await store.list()).length).toBe(5);
  await expect(
    store.createMany([{ path: 'personal/x.mdx', frontmatter: { title: 'x' } }])
  ).rejects.toThrow('createMany only creates pages');
  await expect(
    store.createMany([{ frontmatter: { title: 'x', parentId: 'missing' } }])
  ).rejects.toThrow('Parent page does not exist');
});
