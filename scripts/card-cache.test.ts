import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createCardCache } from './card-cache.mjs';

const DAY = 24 * 60 * 60 * 1000;
const hash = (c: string) => c.repeat(64);
let root = '';
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function workspace() {
  root = await mkdtemp(path.join(os.tmpdir(), 'card-cache-'));
  const pages = path.join(root, 'pages');
  for (const folder of ['_twitter', '_github', '_bookmarks'])
    await mkdir(path.join(pages, folder), { recursive: true });
  const files = {
    note: `_twitter/${hash('a')}.webp`,
    video: `_twitter/${hash('b')}.mp4`,
    history: `_github/${hash('c')}.webp`,
    trash: `_bookmarks/${hash('d')}.webp`,
    published: `_twitter/${hash('e')}.webp`,
    backup: `_twitter/${hash('f')}.webp`,
    unused: `_twitter/${hash('0')}.webp`,
    unused2: `_github/${hash('1')}.webp`,
  };
  for (const file of Object.values(files))
    await writeFile(path.join(pages, file), 'x'.repeat(10));
  const write = async (file: string, text: string) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  };
  await write(
    'pages/blog/note.mdx',
    `<XPostCard avatar="/blog/${files.note}" video="/blog/${files.video}" />`
  );
  await write(
    'history/abc/1.mdx',
    `<GitHubCard avatar="/blog/${files.history}" />`
  );
  await write(
    'operations/trash/x.json',
    JSON.stringify({ image: `/blog/${files.trash}` })
  );
  await write('publications/p/index.json', `"/blog/${files.published}"`);
  await write('backups/old.mdx', `/blog/${files.backup}`);
  return { pages, files, write };
}

test('only files nothing refers to for the whole grace period are removed', async () => {
  const { pages, files, write } = await workspace();
  let time = 1000 * DAY;
  const cache = createCardCache({ root, now: () => time });
  const first = await cache.sweep();
  expect(first.removed).toEqual([]);
  expect(first.report.files).toBe(8);
  expect(first.report.unused.map((item) => item.path).sort()).toEqual(
    [files.unused, files.unused2].sort()
  );
  expect(first.report.unused[0].removeAt).toBe(time + 30 * DAY);

  // 29 days later: still kept. One of them is used again meanwhile.
  time += 29 * DAY;
  await write('pages/blog/again.mdx', `![](/blog/${files.unused2})`);
  expect((await cache.sweep()).removed).toEqual([]);

  // Past 30 days: the one still unused goes; the reused one stays.
  time += 2 * DAY;
  const later = await cache.sweep();
  expect(later.removed.map((item) => item.path)).toEqual([files.unused]);
  const left = await readdir(path.join(pages, '_twitter'));
  expect(left).not.toContain(`${hash('0')}.webp`);
  expect(later.report.unused).toEqual([]);
  expect(later.report.lastRemoved.map((item) => item.path)).toEqual([
    files.unused,
  ]);

  // If the reused file stops being used, its 30 days start again.
  await rm(path.join(root, 'pages/blog/again.mdx'));
  const restarted = await cache.sweep();
  expect(restarted.removed).toEqual([]);
  expect(restarted.report.unused[0].since).toBe(time);
});

test('turned off, it only records; settings are checked', async () => {
  const { files } = await workspace();
  let time = 0;
  const cache = createCardCache({ root, now: () => time });
  await cache.configure({ enabled: false, graceDays: 7 });
  await cache.sweep();
  time += 100 * DAY;
  const off = await cache.sweep();
  expect(off.removed).toEqual([]);
  expect(off.report.enabled).toBe(false);
  expect(off.report.unused).toHaveLength(2);
  // Turned on again: the time unused already counts.
  await cache.configure({ enabled: true });
  const on = await cache.sweep();
  expect(on.removed.map((item) => item.path).sort()).toEqual(
    [files.unused, files.unused2].sort()
  );
  await expect(cache.configure({ graceDays: 3 })).rejects.toThrow(
    '7、30 或 90'
  );
  expect((await cache.report()).graceDays).toBe(7);
});

test('report counts every stored file and what is unused', async () => {
  await workspace();
  const cache = createCardCache({ root, now: () => 0 });
  const report = await cache.report();
  expect(report.files).toBe(8);
  expect(report.bytes).toBe(80);
  expect(report.unusedBytes).toBe(20);
  // Not swept yet: nothing scheduled for removal.
  expect(report.unused.every((item) => item.removeAt === null)).toBe(true);
});
