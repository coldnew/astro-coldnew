import { createHash } from 'node:crypto';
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
import matter from 'gray-matter';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { importLegacyMdx } from './import-legacy-mdx.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
const hash = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
async function fixture() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'legacy-mdx-'))
  );
  roots.push(root);
  const options = {
    converted: path.join(root, 'converted'),
    assetsRoot: path.join(root, 'assets'),
    inventory: path.join(root, 'inventory.json'),
    notesRoot: path.join(root, 'pages'),
    reportFile: path.join(root, 'report.json'),
  };
  await Promise.all(
    [options.converted, options.assetsRoot, options.notesRoot].map((dir) =>
      mkdir(dir)
    )
  );
  await writeFile(
    path.join(options.notesRoot, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const store = createContentStore(options.notesRoot);
  const original = await store.save({
    frontmatter: {
      title: 'Existing',
      workspaceId: 'blog',
      abbrlink: 'aaa',
      published: true,
    },
    markdown: 'Keep newer author edits.',
  });
  const records = [
    {
      file: 'existing.org',
      abbrlink: 'aaa',
      title: 'Existing',
      sha256: hash('old existing source'),
      aliases: [],
    },
    {
      file: 'legacy.org',
      abbrlink: 'bbb',
      title: '我的舊文章',
      sha256: hash('old new source'),
      aliases: ['blog/2013/old/index.html'],
    },
  ];
  await writeFile(options.inventory, JSON.stringify(records));
  await writeFile(
    path.join(options.converted, 'existing.mdx'),
    matter.stringify('Obsolete body.', { title: 'Existing' })
  );
  await writeFile(
    path.join(options.converted, 'legacy.mdx'),
    matter.stringify(
      '![image](legacy/photo.png)\n\n[old article](https://coldnew.github.io/aaa/)\n\n[section](<*My Section>)\n\n```sh\nprintf "$$"\n```\n',
      { title: '我的舊文章', date: '2013-01-01', custom: 'keep metadata' }
    )
  );
  await mkdir(path.join(options.assetsRoot, 'legacy'));
  await writeFile(
    path.join(options.assetsRoot, 'legacy/photo.png'),
    'original attachment bytes'
  );
  return { options, store, original, records };
}

test('dry run, title-based private import, attachment hashing and links preserve existing notes', async () => {
  const { options, store, original } = await fixture();
  expect((await importLegacyMdx(options)).newArticles).toBe(1);
  expect((await store.list()).length).toBe(1);
  const result = await importLegacyMdx({ ...options, apply: true });
  expect(result.newArticles).toBe(1);
  const imported = (await store.list()).find((page) => page.id === 'hexo-bbb');
  if (!imported) throw new Error('Missing imported note');
  expect(imported.path).toBe('blog/我的舊文章.mdx');
  expect(imported.frontmatter).toMatchObject({
    published: false,
    workspaceId: 'blog',
    custom: 'keep metadata',
    alias: ['/bbb/', 'blog/2013/old/index.html'],
  });
  expect(imported.markdown).toContain(`page:${original.id}`);
  expect(imported.markdown).toContain('#my-section');
  expect(imported.markdown).toContain('printf "$$"');
  const report = JSON.parse(await readFile(options.reportFile, 'utf8'));
  const asset = report.articles.find(
    (entry: any) => entry.pageId === imported.id
  ).assets[0];
  expect(hash(await readFile(path.join(options.notesRoot, asset.path)))).toBe(
    asset.sha256
  );
  expect((await store.read(original.path)).revision).toBe(original.revision);
});

test('re-running keeps report, IDs and subsequent author edits; changed legacy sources require review', async () => {
  const { options, store, records } = await fixture();
  await importLegacyMdx({ ...options, apply: true });
  const report = await readFile(options.reportFile, 'utf8');
  const page = (await store.list()).find((page) => page.id === 'hexo-bbb');
  if (!page) throw new Error('Missing imported note');
  const edited = await store.save({
    path: page.path,
    revision: page.revision,
    markdown: 'New author edits after import.',
  });
  expect((await importLegacyMdx({ ...options, apply: true })).newArticles).toBe(
    0
  );
  expect(await readFile(options.reportFile, 'utf8')).toBe(report);
  expect((await store.read(page.path)).revision).toBe(edited.revision);
  records[1].sha256 = hash('changed legacy source');
  await writeFile(options.inventory, JSON.stringify(records));
  await expect(importLegacyMdx({ ...options, apply: true })).rejects.toThrow(
    'Legacy source changed'
  );
  expect((await store.read(page.path)).revision).toBe(edited.revision);
});

test('missing attachments fail preflight without creating any article', async () => {
  const { options, store } = await fixture();
  await rm(path.join(options.assetsRoot, 'legacy/photo.png'));
  await expect(importLegacyMdx({ ...options, apply: true })).rejects.toThrow(
    'Missing legacy attachment'
  );
  expect((await store.list()).length).toBe(1);
});
