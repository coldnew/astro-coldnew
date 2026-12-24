import { spawn } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { createWorkspaceGit } from './workspace-git.mjs';
import { advanceRemote, setup } from './workspace-git-remote-plans.fixture';

test('journal capacity blocks new previews without blocking terminal cleanup', async () => {
  const f = await setup();
  const plan = await f.api().prepareRemote('fetch');
  await f.api().cancelRemotePlan(plan);
  const folder = path.join(f.root, '.git/notes-remote-operations');
  const placeholder = path.join(
    folder,
    '00000000-0000-0000-0000-000000000000.json'
  );
  await writeFile(placeholder, Buffer.alloc(3 * 1024 * 1024));
  await expect(f.api().prepareRemote('fetch')).rejects.toThrow(/空間不足/);
  const cleanup = await f.api().prepareRemoteCleanup(plan);
  expect(await f.api().applyRemoteCleanup(cleanup)).toEqual({
    id: plan.id,
    removed: true,
  });
  await rm(placeholder);
  expect(await f.api().prepareRemote('fetch')).toMatchObject({
    state: 'prepared',
  });
});

test('terminal transport failure is persisted and cannot be silently retried', async () => {
  const f = await setup();
  const plan = await f.api().prepareRemote('fetch');
  await rm(f.remote, { recursive: true });
  expect(await f.api().applyRemoteFetch(plan)).toMatchObject({
    state: 'failed',
  });
  expect((await f.api().remotePlans())[0].state).toBe('failed');
  await expect(f.api().applyRemoteFetch(plan)).rejects.toThrow(/未重送/);
  expect((await f.api().recoverRemoteFetch(plan)).state).toBe('failed');
  await expect(f.api().cancelRemotePlan(plan)).rejects.toThrow(/已開始/);
});

test('tracking changes after transfer are preserved and require explicit review', async () => {
  const f = await setup();
  const next = await advanceRemote(f);
  const plan = await f.api().prepareRemote('fetch');
  await f.git('branch', 'other-local');
  const direct = createWorkspaceGit({
    workspace: f.workspace,
    publications: path.join(f.root, 'publications'),
    remoteHooks: {
      afterFetch: async () => {
        // A tracking symref must never let update-ref dereference a local branch.
        await f.git('symbolic-ref', plan.upstream, 'refs/heads/other-local');
      },
    },
  });
  expect(await direct.applyRemoteFetch(plan)).toMatchObject({
    state: 'needs-review',
    result: { commit: next, trackingApplied: false },
  });
  expect((await f.git('rev-parse', 'other-local')).trim()).toBe(plan.head);
  expect((await f.git('symbolic-ref', plan.upstream)).trim()).toBe(
    'refs/heads/other-local'
  );
});

test.each([
  'beforeFetch',
  'afterFetch',
  'orphanAfterFetch',
])('a killed %s worker is recovered from local ref evidence without reconnecting or resending', async (hook) => {
  const f = await setup();
  const next = await advanceRemote(f);
  const plan = await f.api().prepareRemote('fetch');
  const marker = path.join(f.root, '.git/after-fetch.marker');
  const script = path.join(f.root, '.git/fetch-harness.mjs');
  await writeFile(
    script,
    `
import { createWorkspaceGit } from ${JSON.stringify(new URL('./workspace-git.mjs', import.meta.url).href)};
import { writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
let input = ''; for await (const chunk of process.stdin) input += chunk;
const args = JSON.parse(input);
const api = createWorkspaceGit({ workspace: args.workspace, publications: args.publications, workerGroup: args.group,
  remoteHooks: { [args.hook === 'orphanAfterFetch' ? 'afterFetch' : args.hook]: async () => {
    if (args.hook === 'orphanAfterFetch') spawn('rtk', ['proxy', process.execPath, '-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    await writeFile(args.marker, JSON.stringify({ pid: process.pid })); await new Promise(() => setInterval(() => {}, 1000)); } } });
await api.applyRemoteFetch(args.plan);
`
  );
  const child = spawn(
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', script],
    { detached: true, stdio: ['pipe', 'pipe', 'pipe'] }
  );
  let logs = '';
  child.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  child.stdout.on('data', () => {});
  if (!child.pid) throw new Error('Missing worker');
  const exited = new Promise<void>((resolve) =>
    child.once('close', () => resolve())
  );
  child.stdin.end(
    JSON.stringify({
      workspace: f.workspace,
      publications: path.join(f.root, 'publications'),
      group: child.pid,
      marker,
      plan,
      hook,
    })
  );
  let orphanLive = false;
  try {
    for (let i = 0; ; i++) {
      if (
        await readFile(marker, 'utf8').then(
          () => true,
          () => false
        )
      )
        break;
      if (child.exitCode !== null || child.signalCode !== null || i > 150)
        throw new Error(logs || 'Worker did not reach transfer checkpoint');
      await delay(50);
    }
    const persisted = JSON.parse(
      await readFile(
        path.join(f.root, '.git/notes-remote-operations', `${plan.id}.json`),
        'utf8'
      )
    );
    expect(persisted.state).toBe('applying');
    expect(persisted.workerGroup).toBe(child.pid);
    expect((await f.api().remotePlans())[0].state).toBe('applying');
    await expect(f.api().recoverRemoteFetch(plan)).rejects.toThrow(
      /另一個程序|仍在執行/
    );
    if (hook === 'orphanAfterFetch') {
      const { pid } = JSON.parse(await readFile(marker, 'utf8'));
      orphanLive = true;
      process.kill(pid, 'SIGKILL');
      await exited;
      await expect(f.api().recoverRemoteFetch(plan)).rejects.toThrow(
        /工作群組仍在執行/
      );
    }
    process.kill(-child.pid, 'SIGKILL');
    orphanLive = false;
    await exited;
    const another = await f.api().prepareRemote('fetch');
    await expect(f.api().applyRemoteFetch(another)).rejects.toThrow(
      /先前遠端工作尚未核對/
    );
    // Remote is gone: a recovery that accidentally reconnects cannot succeed.
    await rm(f.remote, { recursive: true });
    await expect(f.api().applyRemoteFetch(plan)).rejects.toThrow(/未重送/);
    const recovered = await f.api().recoverRemoteFetch(plan);
    expect(recovered).toMatchObject(
      hook !== 'beforeFetch'
        ? {
            state: 'succeeded',
            result: { commit: next, trackingApplied: true },
          }
        : { state: 'failed' }
    );
    expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(plan.head);
    expect((await f.git('rev-parse', plan.upstream)).trim()).toBe(
      hook !== 'beforeFetch' ? next : plan.tracking
    );
  } finally {
    if (orphanLive || (child.exitCode === null && child.signalCode === null)) {
      process.kill(-child.pid, 'SIGKILL');
      await exited;
    }
  }
}, 20000);

test('preview survives worker recreation, pins whole repo and cancels without changing Git or contacting remote', async () => {
  const f = await setup();
  const head = await f.git('rev-parse', 'HEAD');
  const index = await readFile(path.join(f.root, '.git/index'));
  const refs = await f.git('show-ref');
  const source = await readFile(path.join(f.workspace, 'pages/note.mdx'));
  const remoteRef = await readFile(
    path.join(f.remote, `refs/heads/${f.branch}`)
  );
  const plan = await f.api().prepareRemote('push');
  expect(plan).toMatchObject({
    state: 'prepared',
    operation: 'push',
    scope: 'repository',
    ref: `refs/heads/${f.branch}`,
    remote: 'fixture',
    targetRef: `refs/heads/${f.branch}`,
    target: f.remote,
    dirty: false,
    ahead: 0,
    behind: 0,
  });
  expect(
    (await f.api().remotePlans()).map((item: { id: string }) => item.id)
  ).toEqual([plan.id]);
  expect(await f.api().checkRemotePlan(plan)).toEqual(plan);
  const file = path.join(
    f.root,
    '.git/notes-remote-operations',
    `${plan.id}.json`
  );
  expect(JSON.parse(await readFile(file, 'utf8')).state).toBe('prepared');
  expect((await f.api().cancelRemotePlan(plan)).state).toBe('cancelled');
  expect((await f.api().cancelRemotePlan(plan)).state).toBe('cancelled');
  expect(await f.api().remotePlans()).toEqual([]);
  await expect(f.api().checkRemotePlan(plan)).rejects.toThrow(/取消/);
  expect(await f.git('rev-parse', 'HEAD')).toBe(head);
  expect(await f.git('show-ref')).toBe(refs);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await readFile(path.join(f.workspace, 'pages/note.mdx'))).toEqual(
    source
  );
  expect(await readFile(path.join(f.remote, `refs/heads/${f.branch}`))).toEqual(
    remoteRef
  );
  await expect(
    readFile(path.join(f.root, '.git/FETCH_HEAD'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
});

test('changed HEAD, worktree or effective remote settings invalidates an existing preview', async () => {
  const f = await setup();
  const old = await f.api().prepareRemote('push');
  await writeFile(path.join(f.root, 'outside.txt'), 'not a note');
  await expect(f.api().checkRemotePlan(old)).rejects.toThrow(/變更/);
  const dirty = await f.api().prepareRemote('push');
  expect(dirty.dirty).toBe(true);
  await f.git('add', 'outside.txt');
  await f.git('commit', '-qm', 'Outside note roots');
  await expect(f.api().checkRemotePlan(dirty)).rejects.toThrow(/變更/);
  const next = await f.api().prepareRemote('push');
  expect(next.ahead).toBe(1);
  await f.git(
    'config',
    'remote.fixture.pushurl',
    'https://user:SECRET@example.invalid/elsewhere.git?token=TOKEN'
  );
  await expect(f.api().checkRemotePlan(next)).rejects.toThrow(/變更/);
  const changed = await f.api().prepareRemote('push');
  expect(changed.target).toBe('https://example.invalid/elsewhere.git');
  expect(JSON.stringify(changed)).not.toMatch(/SECRET|TOKEN|user:/);
  const raw = await readFile(
    path.join(f.root, '.git/notes-remote-operations', `${changed.id}.json`),
    'utf8'
  );
  expect(raw).not.toMatch(/SECRET|TOKEN|user:/);
  await f.git(
    'config',
    '--add',
    'remote.fixture.pushurl',
    'https://other.invalid/repo.git'
  );
  await expect(f.api().prepareRemote('push')).rejects.toThrow(/多個位置/);
});
