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
import { createContentStore } from '../content/content-store.mjs';
import { migrateWorkspaceDirectories } from './workspace-layout.mjs';

let directory: string, root: string;
beforeEach(async () => {
  directory = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'note-layout-'))
  );
  root = path.join(directory, 'pages');
  await mkdir(root);
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
it('migrates legacy IDs, title filenames, parent links, personal assets, nested references and untouched bodies', async () => {
  await mkdir(path.join(root, 'old-assets'));
  await writeFile(
    path.join(root, 'old-assets/image.svg'),
    '<svg>personal</svg>'
  );
  await mkdir(path.join(root, 'nested'));
  await writeFile(path.join(root, 'nested/public.svg'), '<svg>blog</svg>');
  const personal =
    '---\ntitle: 個人 Note\nworkspaceId: personal\ncustom: preserved\n---\n\n![image](old-assets/image.svg "Caption")\n\nText **unchanged**.\n';
  await writeFile(path.join(root, 'note-uuid.mdx'), personal);
  await writeFile(
    path.join(root, 'nested/old.mdx'),
    '---\ntitle: Blog Title\n---\n\n![diagram](public.svg)\n\n[Personal](../note-uuid.mdx)\n'
  );
  const before = createContentStore(root),
    old = await before.read('note-uuid.mdx'),
    article = await before.read('nested/old.mdx');
  const plan = await migrateWorkspaceDirectories({ root });
  expect(plan.notes).toBe(2);
  expect(fs.existsSync(path.join(root, '.layout.json'))).toBe(false);
  const result = await migrateWorkspaceDirectories({ root, apply: true });
  expect(result.backup).toBeTruthy();
  const after = createContentStore(root),
    note = await after.read('note-uuid.mdx'),
    blog = await after.read('nested/old.mdx');
  expect(note.path).toBe('personal/個人-note.mdx');
  expect(note.id).toBe(old.id);
  expect(note.markdown).toBe(old.markdown);
  expect(note.frontmatter.custom).toBe('preserved');
  expect(blog.path).toBe('blog/blog-title.mdx');
  expect(blog.id).toBe(article.id);
  expect(blog.markdown).toContain('nested/public.svg');
  expect(blog.markdown).toContain(`page:${old.id}`);
  expect(
    await readFile(path.join(root, 'personal/old-assets/image.svg'), 'utf8')
  ).toBe('<svg>personal</svg>');
  expect(fs.existsSync(path.join(root, 'blog/old-assets/image.svg'))).toBe(
    false
  );
  expect(
    await readFile(path.join(root, 'blog/nested/public.svg'), 'utf8')
  ).toBe('<svg>blog</svg>');
  expect(
    await readFile(path.join(result.backup, 'note-uuid.mdx'), 'utf8')
  ).toBe(personal);
  expect(
    (await migrateWorkspaceDirectories({ root, apply: true })).alreadyMigrated
  ).toBe(true);
});
it('retains shared downloaded avatars, orphan files and import metadata', async () => {
  await mkdir(path.join(root, '_twitter'));
  await writeFile(path.join(root, '_twitter/avatar.webp'), 'avatar');
  await writeFile(path.join(root, 'unreferenced.pdf'), 'original document');
  await writeFile(path.join(root, '.legacy-import.json'), '{}');
  await writeFile(
    path.join(root, 'old.mdx'),
    '---\ntitle: Title\n---\n\nBody.\n'
  );
  await migrateWorkspaceDirectories({ root, apply: true });
  expect(await readFile(path.join(root, '_twitter/avatar.webp'), 'utf8')).toBe(
    'avatar'
  );
  expect(await readFile(path.join(root, 'blog/unreferenced.pdf'), 'utf8')).toBe(
    'original document'
  );
  expect(await readFile(path.join(root, '.legacy-import.json'), 'utf8')).toBe(
    '{}'
  );
});
