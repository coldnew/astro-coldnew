import { execFile } from 'node:child_process';
import {
  chmod,
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceGit } from '../workspace/workspace-git.mjs';
import { createContentStore } from './content-store.mjs';
import { createGitNoteRestore } from './git-note-restore.mjs';
import { createNoteHistory } from './note-history.mjs';
import { stringifyNote } from './note-paths.mjs';
import { createReliableNoteSave } from './reliable-note-save.mjs';

const execute = promisify(execFile);
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'git-note-restore-'))
  );
  roots.push(root);
  const workspace = path.join(root, 'workspace'),
    pages = path.join(workspace, 'pages');
  await mkdir(pages, { recursive: true });
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const store = createContentStore(pages);
  const original = await store.save({
    frontmatter: { title: 'Original', workspaceId: 'personal', custom: 'old' },
    markdown:
      '\n<Unknown value={items.map(x => x)} />\n\n![photo](images/a.png?size=2#detail)\n\n<Twitter video="images/a.mp4" photos="images/a.png  images/b.png" />\n\n[self](original.mdx)\n',
  });
  await mkdir(path.join(pages, 'personal/images'));
  for (const name of ['a.png', 'b.png', 'a.mp4'])
    await writeFile(path.join(pages, 'personal/images', name), `DATA ${name}`);
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Test');
  await git('config', 'user.email', 'test@example.invalid');
  await git('add', '.');
  await git('commit', '-qm', 'Original');
  const commitId = (await git('rev-parse', 'HEAD')).trim();
  const renamed = await store.save({
    path: original.path,
    revision: original.revision,
    frontmatter: {
      title: 'Current',
      custom: { keep: true },
      published: false,
      tags: ['current'],
    },
    markdown: original.markdown,
  });
  await git('add', '.');
  await git('commit', '-qm', 'Rename');
  const current = await store.save({
    path: renamed.path,
    revision: renamed.revision,
    frontmatter: {},
    markdown: 'CURRENT BODY\n',
  });
  await git('add', '.');
  await git('commit', '-qm', 'Edit body');
  await writeFile(path.join(root, 'code.ts'), 'UNRELATED');
  await git('add', 'code.ts');
  const history = createNoteHistory(path.join(workspace, 'history'));
  let checkpoints = 0,
    writes = 0;
  const checkpoint = async (page, options) => {
    checkpoints++;
    return history.checkpoint(
      page.id,
      stringifyNote(page.markdown, page.frontmatter),
      options
    );
  };
  const reliable = createReliableNoteSave({
    directory: path.join(workspace, 'operations/saves'),
    store,
    save: async (payload) => {
      writes++;
      return store.save(payload);
    },
  });
  const deps = {
    git: createWorkspaceGit({
      workspace,
      publications: path.join(root, 'publications'),
    }),
    store,
    notesRoot: pages,
    checkpoint,
    save: (payload) => reliable.execute(payload),
  };
  const request = {
    path: current.path,
    pageId: current.id,
    revision: current.revision,
    commitId,
  };
  return {
    root,
    pages,
    git,
    store,
    current,
    original,
    history,
    deps,
    request,
    restore: createGitNoteRestore(deps),
    counts: () => ({ checkpoints, writes }),
  };
}

test('review is read-only; restore preserves identity and current metadata, checkpoints and unrelated Git staging', async () => {
  const f = await setup();
  const index = await readFile(path.join(f.root, '.git/index')),
    head = await f.git('rev-parse', 'HEAD');
  const plan = await f.restore.prepare(f.request);
  expect(plan.title).toBe('Original');
  expect(plan.markdown).toContain('<Unknown value={items.map(x => x)} />');
  expect(plan.markdown).toContain(`[self](page:${f.current.id})`);
  expect(plan.markdown).toContain(
    '![photo](/blog/personal/images/a.png?size=2#detail)'
  );
  expect(plan.markdown).toContain(
    'photos="/blog/personal/images/a.png  /blog/personal/images/b.png"'
  );
  expect(plan.assets).toHaveLength(3);
  expect(f.counts()).toEqual({ checkpoints: 0, writes: 0 });
  expect((await f.store.read(f.current.path)).revision).toBe(
    f.current.revision
  );
  const result = await f.restore.apply({ id: plan.id, token: plan.token });
  expect(result.post.id).toBe(f.current.id);
  expect(result.post.path).toBe(f.original.path);
  expect(result.post.frontmatter).toMatchObject({
    custom: { keep: true },
    published: false,
    tags: ['current'],
    workspaceId: 'personal',
  });
  expect(result.post.markdown).toBe(plan.markdown);
  const versions = await f.history.list(f.current.id);
  expect(versions).toHaveLength(1);
  expect((await f.history.read(f.current.id, versions[0].id)).markdown).toBe(
    f.current.markdown
  );
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await f.git('rev-parse', 'HEAD')).toBe(head);
  expect(f.counts()).toEqual({ checkpoints: 1, writes: 1 });
});

test('source and attachment changes invalidate the reviewed plan without overwriting', async () => {
  const f = await setup();
  const plan = await f.restore.prepare(f.request);
  await writeFile(path.join(f.pages, 'personal/images/a.png'), 'CHANGED');
  await expect(
    f.restore.apply({ id: plan.id, token: plan.token })
  ).rejects.toThrow(/變更/);
  expect(f.counts().writes).toBe(0);
  const another = await f.restore.prepare(f.request);
  const latest = await f.store.save({
    path: f.current.path,
    revision: f.current.revision,
    frontmatter: {},
    markdown: 'NEWER INPUT',
  });
  await expect(
    f.restore.apply({ id: another.id, token: another.token })
  ).rejects.toThrow(/變更/);
  expect((await f.store.read(latest.path)).markdown).toBe('NEWER INPUT');
});

test('missing attachments and locked or trashed notes cannot be reviewed', async () => {
  const f = await setup();
  await rm(path.join(f.pages, 'personal/images/a.mp4'));
  await expect(f.restore.prepare(f.request)).rejects.toThrow(/附件已遺失/);
  const locked = await f.store.save({
    path: f.current.path,
    revision: f.current.revision,
    frontmatter: { locked: true },
    markdown: f.current.markdown,
  });
  await expect(
    f.restore.prepare({ ...f.request, revision: locked.revision })
  ).rejects.toThrow(/鎖定/);
  const trashed = await f.store.save({
    path: locked.path,
    revision: locked.revision,
    frontmatter: { locked: false, deletedAt: new Date().toISOString() },
    markdown: locked.markdown,
  });
  await expect(
    f.restore.prepare({ ...f.request, revision: trashed.revision })
  ).rejects.toThrow(/垃圾桶/);
});

test('a failed checkpoint prevents writing and restarted servers require fresh review', async () => {
  const f = await setup();
  const blocked = createGitNoteRestore({
    ...f.deps,
    checkpoint: async () => {
      throw new Error('disk unavailable');
    },
  });
  const plan = await blocked.prepare(f.request);
  await expect(
    blocked.apply({ id: plan.id, token: plan.token })
  ).rejects.toThrow('disk unavailable');
  expect(f.counts().writes).toBe(0);
  await expect(
    createGitNoteRestore(f.deps).apply({ id: plan.id, token: plan.token })
  ).rejects.toThrow(/重啟/);
});

test('real checkpoint directory EACCES leaves the source untouched', async () => {
  const f = await setup();
  const plan = await f.restore.prepare(f.request);
  const directory = path.join(f.root, 'workspace/history');
  await mkdir(directory);
  await chmod(directory, 0o500);
  try {
    await expect(
      f.restore.apply({ id: plan.id, token: plan.token })
    ).rejects.toMatchObject({ code: 'EACCES' });
    expect((await f.store.read(f.current.path)).revision).toBe(
      f.current.revision
    );
    expect(f.counts().writes).toBe(0);
  } finally {
    await chmod(directory, 0o700);
  }
});

test.each([
  'symlink',
  'hardlink',
])('linked historical attachment is refused (%s)', async (kind) => {
  const f = await setup();
  const target = path.join(f.pages, 'personal/images/a.mp4');
  const outside = path.join(f.root, 'outside.mp4');
  await writeFile(outside, 'OUTSIDE');
  await rm(target);
  if (kind === 'symlink') await symlink(outside, target);
  else await link(outside, target);
  await expect(f.restore.prepare(f.request)).rejects.toThrow(
    /symlink|一般檔案/
  );
  expect(f.counts().writes).toBe(0);
});

test('duplicate clicks and lost acknowledgements never replay the historical overwrite', async () => {
  const f = await setup();
  const lost = createGitNoteRestore({
    ...f.deps,
    save: async (payload) => {
      await f.deps.save(payload);
      throw new Error('ack lost');
    },
  });
  const plan = await lost.prepare(f.request);
  const responses = await Promise.allSettled([
    lost.apply({ id: plan.id, token: plan.token }),
    lost.apply({ id: plan.id, token: plan.token }),
  ]);
  expect(responses.every((result) => result.status === 'rejected')).toBe(true);
  expect(f.counts().writes).toBe(1);
  const restored = await f.store.read(f.original.path);
  expect(restored.markdown).toBe(plan.markdown);
  const newer = await f.store.save({
    path: restored.path,
    revision: restored.revision,
    frontmatter: {},
    markdown: 'AFTER ACK LOSS',
  });
  await expect(lost.apply({ id: plan.id, token: plan.token })).rejects.toThrow(
    /不要重送/
  );
  expect((await f.store.read(newer.path)).markdown).toBe('AFTER ACK LOSS');
});
