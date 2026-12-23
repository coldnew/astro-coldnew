import { spawn } from 'node:child_process';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import { verifyWorkspaceGitPull } from './workspace-git-pull-verify.mjs';
import {
  advanceRemote,
  execute,
  setup,
} from './workspace-git-remote-plans.fixture';

test('pull previews a renamed note and new attachment without writing source, refs or index', async () => {
  const f = await setup();
  const original = path.join(f.workspace, 'pages/note.mdx');
  const note = await readFile(original);
  const next = await advanceRemote(f, async (peer) => {
    await rename(
      path.join(peer, 'workspace/pages/note.mdx'),
      path.join(peer, 'workspace/pages/新標題.mdx')
    );
    await writeFile(
      path.join(peer, 'workspace/pages/picture.bin'),
      Buffer.from([0, 255])
    );
  });
  await f.git('fetch', 'fixture', f.branch);
  const refs = await f.git('show-ref');
  const index = await readFile(path.join(f.root, '.git/index'));
  const fetchHead = await readFile(path.join(f.root, '.git/FETCH_HEAD'));
  await rm(f.remote, { recursive: true });
  const plan = await f.api().prepareRemote('pull');
  expect(plan.pull).toMatchObject({
    to: next,
    changes: expect.arrayContaining([
      expect.objectContaining({
        path: 'workspace/pages/新標題.mdx',
        original: 'workspace/pages/note.mdx',
        beforeNote: expect.objectContaining({ id: 'stable' }),
        afterNote: expect.objectContaining({ id: 'stable' }),
      }),
      expect.objectContaining({ path: 'workspace/pages/picture.bin' }),
    ]),
  });
  expect(await f.api().checkRemotePlan(plan)).toEqual(plan);
  expect(await f.git('show-ref')).toBe(refs);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await readFile(path.join(f.root, '.git/FETCH_HEAD'))).toEqual(
    fetchHead
  );
  expect(await readFile(original)).toEqual(note);
});

test('pull completion refuses an ignored file recreated at a deleted path', async () => {
  const f = await setup();
  await advanceRemote(f, async (peer) => {
    await rm(path.join(peer, 'workspace/pages/note.mdx'));
  });
  await f.git('fetch', 'fixture', f.branch);
  const plan = await f.api().prepareRemote('pull');
  await f.api().applyRemotePull(plan);
  const verify = () =>
    verifyWorkspaceGitPull(
      (_root: string, args: string[]) => f.git(...args),
      { root: f.root },
      plan
    );
  expect(await verify()).toBe(true);
  const indexLock = path.join(f.root, '.git/index.lock');
  await writeFile(indexLock, 'Interrupted index lock');
  expect(await verify()).toBe(false);
  await rm(indexLock);
  await writeFile(
    path.join(f.root, '.git/info/exclude'),
    '/workspace/pages/note.mdx\n'
  );
  await writeFile(
    path.join(f.workspace, 'pages/note.mdx'),
    'Unexpected remainder'
  );
  expect(await f.git('status', '--porcelain')).toBe('');
  expect(await verify()).toBe(false);
});

test('pull completion requires the pinned branch, exact index and checked-out bytes', async () => {
  const f = await setup();
  await advanceRemote(f, async (peer) => {
    await writeFile(
      path.join(peer, 'workspace/pages/note.mdx'),
      '---\nid: stable\n---\nIncoming\n'
    );
  });
  await f.git('fetch', 'fixture', f.branch);
  const plan = await f.api().prepareRemote('pull');
  const verify = () =>
    verifyWorkspaceGitPull(
      (_root: string, args: string[]) => f.git(...args),
      { root: f.root },
      plan
    );
  expect(await verify()).toBe(false);
  await writeFile(path.join(f.root, 'local-only'), 'Do not overwrite');
  await expect(f.api().applyRemotePull(plan)).rejects.toThrow(/未提交|未追蹤/);
  await expect(
    readFile(path.join(f.workspace, 'pages/.workspace-transition.json'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
  await rm(path.join(f.root, 'local-only'));
  const confirmation = { id: plan.id, token: plan.token };
  expect(await f.api().applyRemotePull(confirmation)).toMatchObject({
    state: 'succeeded',
    result: { commit: plan.pull.to },
  });
  expect(await f.api().applyRemotePull(confirmation)).toMatchObject({
    state: 'succeeded',
  });
  expect(await verify()).toBe(true);
  const note = path.join(f.workspace, 'pages/note.mdx');
  const incoming = await readFile(note);
  await writeFile(note, 'Unexpected contents');
  expect(await verify()).toBe(false);
  await f.git('add', '--', 'workspace/pages/note.mdx');
  await writeFile(note, incoming);
  expect(await verify()).toBe(false);
  await f.git('add', '--', 'workspace/pages/note.mdx');
  await f.git('update-index', '--assume-unchanged', 'workspace/pages/note.mdx');
  expect(await verify()).toBe(false);
});

test.each([
  'before',
  'after',
  'mixed',
  'before-journal',
])('pull recovers a stopped worker %s checkout', async (when) => {
  const f = await setup();
  const next = await advanceRemote(f);
  await f.git('fetch', 'fixture', f.branch);
  const plan = await f.api().prepareRemote('pull');
  const pages = path.join(f.workspace, 'pages');
  const journal = path.join(
    f.root,
    '.git/notes-remote-operations',
    `${plan.id}.json`
  );
  const worker = spawn(
    'rtk',
    [
      'proxy',
      process.execPath,
      '--input-type=module',
      '-e',
      `
    import { readFile, writeFile } from 'node:fs/promises';
    import { execFileSync } from 'node:child_process';
    import { runWorkspaceTransition } from ${JSON.stringify(new URL('./workspace-transition.mjs', import.meta.url).href)};
    const journal = ${JSON.stringify(journal)};
    const record = JSON.parse(await readFile(journal, 'utf8'));
    const group = Number(execFileSync('rtk', ['proxy', 'ps', '-o', 'pgid=', '-p', String(process.pid)]));
    try {
      await runWorkspaceTransition(${JSON.stringify(pages)}, {
        id: record.plan.id, token: record.token, workerGroup: group,
      }, async () => {
        if (${JSON.stringify(when)} === 'before-journal')
          process.kill(-group, 'SIGKILL');
        await writeFile(journal, JSON.stringify({ ...record, state: 'applying', workerGroup: group }));
        if (${JSON.stringify(when)} !== 'before')
          execFileSync('rtk', ['proxy', 'git', 'merge', '--ff-only', ${JSON.stringify(next)}]);
        if (${JSON.stringify(when)} === 'mixed')
          await writeFile('remote-only.mdx', 'Partial contents');
        process.kill(-group, 'SIGKILL');
      }, async () => false);
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  `,
    ],
    { cwd: f.root, detached: true, stdio: 'ignore' }
  );
  const signal = await new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('close', (_, signal) => resolve(signal));
  });
  expect(signal).toBe('SIGKILL');
  if (when === 'before-journal')
    await expect(f.api().cancelRemotePlan(plan)).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
  else await expect(f.api().applyRemotePull(plan)).rejects.toThrow(/未重送/);
  const before = await f.git('rev-parse', 'HEAD');
  if (when === 'mixed') {
    const marker = path.join(pages, '.workspace-transition.json');
    const evidence = await readFile(marker);
    await expect(f.api().recoverRemotePull(plan)).rejects.toThrow();
    expect(await readFile(marker)).toEqual(evidence);
    expect(await f.git('rev-parse', 'HEAD')).toBe(before);
    expect(await readFile(path.join(f.root, 'remote-only.mdx'), 'utf8')).toBe(
      'Partial contents'
    );
    return;
  }
  const result = await f.api().recoverRemotePull(plan);
  expect(result.state).toBe(when === 'after' ? 'succeeded' : 'failed');
  expect(await f.git('rev-parse', 'HEAD')).toBe(before);
  await expect(
    readFile(path.join(pages, '.workspace-transition.json'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
});

test('pull rejects ignored files at incoming paths and detects changed or duplicate ignored notes', async () => {
  const f = await setup();
  await writeFile(
    path.join(f.root, '.git/info/exclude'),
    '/remote-only.mdx\n/workspace/pages/local.mdx\n'
  );
  await advanceRemote(f);
  await f.git('fetch', 'fixture', f.branch);
  const collision = path.join(f.root, 'remote-only.mdx');
  await writeFile(collision, 'Local only');
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(/覆蓋本機內容/);
  expect(await readFile(collision, 'utf8')).toBe('Local only');
  await rm(collision);
  const local = path.join(f.workspace, 'pages/local.mdx');
  await writeFile(local, '---\nid: stable\n---\nLocal');
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(
    /ignored 筆記衝突/
  );
  await writeFile(local, '---\nid: private\n---\nLocal');
  const plan = await f.api().prepareRemote('pull');
  await writeFile(local, '---\nid: private\n---\nEdited');
  await expect(f.api().checkRemotePlan(plan)).rejects.toThrow(/變更/);
});

test.each([
  ['pages/.WORKSPACE-TRANSITION.JSON', '{}', /保留的工作區/],
  ['pages/unsafe.mdx', '---js\n({ id: "unsafe" })\n---\n', /未執行其他語言/],
])('pull rejects unsafe candidate %s', async (relative, body, error) => {
  const f = await setup();
  await advanceRemote(f, async (peer) => {
    const file = path.join('workspace', relative);
    await writeFile(path.join(peer, file), body);
    await execute('rtk', ['proxy', 'git', 'add', '-f', '--', file], {
      cwd: peer,
    });
  });
  await f.git('fetch', 'fixture', f.branch);
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(error);
  await expect(
    readFile(path.join(f.workspace, relative))
  ).rejects.toMatchObject({
    code: 'ENOENT',
  });
});
