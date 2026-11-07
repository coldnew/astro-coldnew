import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { createInbox } from './inbox.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

test('captures append to one inbox page with time headings', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'inbox-'));
  roots.push(root);
  const store = createContentStore(root);
  const save = (payload: Record<string, unknown>) =>
    store.save({ path: 'inbox.mdx', ...payload });
  const inbox = createInbox({
    store,
    save,
    now: () => new Date(2026, 10, 7, 9, 5),
  });
  await Promise.all([
    inbox.add('personal', '買牛奶'),
    inbox.add('personal', '想法 {x} <y'),
  ]);
  const raw = await readFile(path.join(root, 'inbox.mdx'), 'utf8');
  expect(raw).toMatch(/inbox: true/);
  expect(raw).toMatch(/published: false/);
  expect(raw.split('---\n')[2]).toBe(
    '### 2026-11-07 09:05\n\n買牛奶\n\n### 2026-11-07 09:05\n\n想法 \\{x\\} \\<y\n'
  );
  await expect(inbox.add('personal', '   ')).rejects.toMatchObject({
    status: 400,
  });
});

test('an edit made meanwhile is kept: the append retries on the new version', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'inbox-'));
  roots.push(root);
  const store = createContentStore(root);
  let first = true;
  const save = async (payload: Record<string, unknown>) => {
    if (payload.revision && first) {
      first = false;
      // Someone edits the inbox between the read and the write.
      const file = path.join(root, 'inbox.mdx');
      await writeFile(
        file,
        (await readFile(file, 'utf8')).replace('Old', 'Old edited')
      );
    }
    return store.save({ path: 'inbox.mdx', ...payload });
  };
  await store.save({
    path: 'inbox.mdx',
    frontmatter: { title: '收件匣', workspaceId: 'personal', inbox: true },
    markdown: 'Old\n',
  });
  const inbox = createInbox({
    store,
    save,
    now: () => new Date(2026, 10, 7, 9, 5),
  });
  await inbox.add('personal', 'New');
  const raw = await readFile(path.join(root, 'inbox.mdx'), 'utf8');
  expect(raw.split('---\n')[2]).toBe(
    'Old edited\n\n### 2026-11-07 09:05\n\nNew\n'
  );
});
