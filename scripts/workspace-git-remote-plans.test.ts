import { execFile, spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';
import { createWorkspaceGit } from './workspace-git.mjs';
import { verifyWorkspaceGitPull } from './workspace-git-pull-verify.mjs';

const execute = promisify(execFile);
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'git-remote-plans-'));
  roots.push(root);
  const workspace = path.join(root, 'workspace');
  const publications = path.join(root, 'publications');
  const remote = path.join(root, 'bare repo.git');
  await mkdir(path.join(workspace, 'pages'), { recursive: true });
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Fixture');
  await git('config', 'user.email', 'fixture@example.invalid');
  await writeFile(
    path.join(workspace, 'pages/note.mdx'),
    '---\nid: stable\n---\n<Unknown value={local} />\n'
  );
  await writeFile(
    path.join(root, '.gitignore'),
    '/bare repo.git/\n.workspace-writer.sqlite*\n.workspace-transition.json\n'
  );
  await git('add', '.');
  await git('commit', '-qm', 'Initial');
  await git('init', '--bare', '-q', remote);
  await git('remote', 'add', 'fixture', remote);
  const branch = (await git('branch', '--show-current')).trim();
  await git('push', '-u', 'fixture', branch);
  const api = () => createWorkspaceGit({ workspace, publications });
  return { root, workspace, remote, branch, git, api };
}

async function advanceRemote(
  f: Awaited<ReturnType<typeof setup>>,
  change?: (peer: string) => Promise<void>
) {
  const peer = await mkdtemp(path.join(os.tmpdir(), 'git-fetch-peer-'));
  roots.push(peer);
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: peer })).stdout;
  await git('clone', '-q', '--branch', f.branch, f.remote, '.');
  await git('config', 'user.name', 'Peer');
  await git('config', 'user.email', 'peer@example.invalid');
  await writeFile(
    path.join(peer, 'remote-only.mdx'),
    '<Unknown from="remote" />'
  );
  await change?.(peer);
  await git('add', '.');
  await git('commit', '-qm', 'Remote next');
  await git('push', 'origin', f.branch);
  await git('branch', 'other');
  await git('tag', 'remote-only');
  await git('push', 'origin', 'other', 'refs/tags/remote-only');
  return (await git('rev-parse', 'HEAD')).trim();
}

test('explicit fetch isolates one branch, overrides tag/prune/refmap config and preserves HEAD, index, notes and FETCH_HEAD', async () => {
  const f = await setup();
  const next = await advanceRemote(f);
  const head = (await f.git('rev-parse', 'HEAD')).trim();
  await f.git('config', 'fetch.prune', 'true');
  await f.git('config', 'fetch.pruneTags', 'true');
  await f.git('config', 'remote.fixture.tagOpt', '--tags');
  await f.git('update-ref', 'refs/remotes/fixture/stale', head);
  await f.git('tag', 'local-only');
  const index = await readFile(path.join(f.root, '.git/index'));
  const note = await readFile(path.join(f.workspace, 'pages/note.mdx'));
  const plan = await f.api().prepareRemote('fetch');
  const result = await f.api().applyRemoteFetch(plan);
  expect(result).toMatchObject({
    state: 'succeeded',
    result: { commit: next, trackingApplied: true },
  });
  expect(
    (await f.git('rev-parse', `refs/remotes/fixture/${f.branch}`)).trim()
  ).toBe(next);
  expect(
    (await f.git('rev-parse', `refs/notes-remote/${plan.id}`)).trim()
  ).toBe(next);
  expect((await f.git('rev-parse', 'refs/remotes/fixture/stale')).trim()).toBe(
    head
  );
  expect((await f.git('tag', '--list')).trim()).toBe('local-only');
  expect(
    await f
      .git('show-ref', '--verify', '--quiet', 'refs/remotes/fixture/other')
      .then(
        () => true,
        () => false
      )
  ).toBe(false);
  expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(head);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await readFile(path.join(f.workspace, 'pages/note.mdx'))).toEqual(
    note
  );
  await expect(
    readFile(path.join(f.root, '.git/FETCH_HEAD'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
  // A repeated confirmation returns persisted success, without a second fetch.
  await rm(f.remote, { recursive: true });
  expect((await f.api().applyRemoteFetch(plan)).state).toBe('succeeded');
  expect((await f.api().recoverRemoteFetch(plan)).state).toBe('succeeded');
});

test('cleanup removes only the selected terminal journal and matching evidence ref', async () => {
  const f = await setup();
  const next = await advanceRemote(f);
  const plan = await f.api().prepareRemote('fetch');
  await expect(f.api().prepareRemoteCleanup(plan)).rejects.toThrow(/待核對/);
  await f.api().applyRemoteFetch(plan);
  const evidence = `refs/notes-remote/${plan.id}`;
  const preview = await f.api().prepareRemoteCleanup(plan);
  expect(preview).toMatchObject({
    state: 'succeeded',
    evidence: { ref: evidence, oid: next },
  });
  const head = (await f.git('rev-parse', 'HEAD')).trim();
  await f.git('update-ref', evidence, head);
  await expect(f.api().applyRemoteCleanup(preview)).rejects.toThrow(/證據 ref/);
  await f.git('update-ref', evidence, next);
  const keep = await f.api().prepareRemote('push');
  await expect(
    f.api().applyRemoteCleanup({ ...preview, token: '0'.repeat(64) })
  ).rejects.toThrow(/預覽已變更/);
  expect(await f.api().applyRemoteCleanup(preview)).toEqual({
    id: plan.id,
    removed: true,
  });
  await expect(f.git('show-ref', '--verify', evidence)).rejects.toThrow();
  expect(
    (await f.git('rev-parse', `refs/remotes/fixture/${f.branch}`)).trim()
  ).toBe(next);
  expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(head);
  expect((await f.api().remotePlans()).map((record) => record.id)).toEqual([
    keep.id,
  ]);
});

test('remote setup is a local confirmation and never contacts or overwrites a remote', async () => {
  const f = await setup();
  const url = path.join(f.root, 'unreachable.git');
  const input = { name: 'first', url };
  const config = await readFile(path.join(f.root, '.git/config'));
  const preview = await f.api().prepareRemoteSetup(input);
  expect(await readFile(path.join(f.root, '.git/config'))).toEqual(config);
  await expect(
    f.api().prepareRemoteSetup({
      name: 'secret',
      url: 'https://user:password@example.invalid/repo',
    })
  ).rejects.toThrow(/密碼/);
  await f.git('config', 'notes.fixture', 'changed');
  await expect(f.api().applyRemoteSetup(preview)).rejects.toThrow(/已變更/);
  const fresh = await f.api().prepareRemoteSetup(input);
  expect(await f.api().applyRemoteSetup(fresh)).toEqual({
    ...input,
    configured: true,
  });
  expect((await f.git('remote', 'get-url', 'first')).trim()).toBe(url);
  expect((await f.git('config', '--get', 'remote.first.fetch')).trim()).toBe(
    '+refs/heads/*:refs/remotes/first/*'
  );
  await expect(f.api().applyRemoteSetup(fresh)).rejects.toThrow(/已存在/);
  await expect(readFile(url)).rejects.toMatchObject({ code: 'ENOENT' });
  expect((await f.git('rev-parse', '--abbrev-ref', '@{upstream}')).trim()).toBe(
    `fixture/${f.branch}`
  );
});

test('explicit branch creation pushes the frozen commit and refuses existing branches', async () => {
  const f = await setup();
  const empty = path.join(f.root, 'first.git');
  await f.git('init', '--bare', '-q', empty);
  await f.git('remote', 'add', 'first', empty);
  await f.git('branch', '--unset-upstream');
  const input = { remote: 'first', branch: 'notes/first' };
  const plan = await f.api().prepareRemote('create-branch', input);
  expect(plan.targetRef).toBe('refs/heads/notes/first');
  await expect(f.git('--git-dir', empty, 'show-ref')).rejects.toThrow();
  await expect(f.api().applyRemotePush(plan)).rejects.toThrow(/不是推送/);
  expect(await f.api().applyRemoteCreateBranch(plan)).toMatchObject({
    state: 'succeeded',
    result: { commit: plan.head },
  });
  expect(
    (await f.git('--git-dir', empty, 'rev-parse', plan.targetRef)).trim()
  ).toBe(plan.head);
  const duplicate = await f.api().prepareRemote('create-branch', input);
  expect(await f.api().applyRemoteCreateBranch(duplicate)).toMatchObject({
    state: 'failed',
    message: expect.stringContaining('已存在'),
  });
  await expect(
    f.git('config', '--get', `branch.${f.branch}.remote`)
  ).rejects.toThrow();
});

test('branch creation cannot overwrite a branch created after remote observation', async () => {
  const f = await setup();
  const old = (await f.git('rev-parse', 'HEAD')).trim();
  await f.git('commit', '--allow-empty', '-qm', 'Local next');
  const target = 'refs/heads/new-notes';
  const git = createWorkspaceGit({
    workspace: f.workspace,
    publications: path.join(f.root, 'publications'),
    remoteHooks: {
      beforePush: () => f.git('--git-dir', f.remote, 'update-ref', target, old),
    },
  });
  const plan = await git.prepareRemote('create-branch', {
    remote: 'fixture',
    branch: 'new-notes',
  });
  expect(await git.applyRemoteCreateBranch(plan)).toMatchObject({
    state: 'failed',
  });
  expect((await f.git('--git-dir', f.remote, 'rev-parse', target)).trim()).toBe(
    old
  );
});

test('upstream selection pins the local and remote tracking branches without contacting the remote', async () => {
  const f = await setup();
  await advanceRemote(f);
  await f.git('branch', '--unset-upstream');
  const input = { remote: 'fixture', branch: 'other' };
  await expect(f.api().prepareRemote('fetch')).rejects.toThrow(/上游/);
  const fetchPlan = await f.api().prepareRemote('fetch', { selection: input });
  expect(fetchPlan.selection).toEqual(input);
  expect(await f.api().applyRemoteFetch(fetchPlan)).toMatchObject({
    state: 'succeeded',
    result: { trackingApplied: true },
  });
  await expect(
    f.git('rev-parse', '--abbrev-ref', '@{upstream}')
  ).rejects.toThrow();
  const head = await f.git('rev-parse', 'HEAD');
  const preview = await f.api().prepareRemoteUpstream(input);
  expect(preview.target).toBe('refs/remotes/fixture/other');
  expect(preview.current).toBe('');
  await f.git('config', 'notes.fixture', 'changed');
  await expect(f.api().applyRemoteUpstream(preview)).rejects.toThrow(/已變更/);
  await rm(f.remote, { recursive: true });
  const fresh = await f.api().prepareRemoteUpstream(input);
  expect(await f.api().applyRemoteUpstream(fresh)).toMatchObject({
    configured: true,
  });
  expect((await f.git('rev-parse', '--abbrev-ref', '@{upstream}')).trim()).toBe(
    'fixture/other'
  );
  expect(await f.git('rev-parse', 'HEAD')).toBe(head);
  await expect(
    f.api().prepareRemoteUpstream({ ...input, branch: 'missing' })
  ).rejects.toThrow(/尚無/);
});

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

test('pull protects unrelated staged and untracked files; no automatic stash, merge or cleanup', async () => {
  const f = await setup();
  const clean = await f.api().prepareRemote('pull');
  await writeFile(path.join(f.root, 'code.ts'), 'unsaved code');
  await expect(f.api().checkRemotePlan(clean)).rejects.toThrow(/未提交|未追蹤/);
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(/未提交|未追蹤/);
  await f.git('add', 'code.ts');
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(/未提交|未追蹤/);
  await f.git('commit', '-qm', 'Local only');
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(/獨有提交/);
  expect(await readFile(path.join(f.root, 'code.ts'), 'utf8')).toBe(
    'unsaved code'
  );
  expect(await f.git('stash', 'list')).toBe('');
});

test('fetch and push previews stay local without a tracking object; pull requires a known version', async () => {
  const f = await setup();
  await f.git('update-ref', '-d', `refs/remotes/fixture/${f.branch}`);
  await f.git(
    'remote',
    'set-url',
    'fixture',
    'https://unreachable.invalid/private.git'
  );
  expect(await f.api().prepareRemote('fetch')).toMatchObject({
    tracking: null,
    ahead: null,
    behind: null,
    target: 'https://unreachable.invalid/private.git',
  });
  expect(await f.api().prepareRemote('push')).toMatchObject({
    tracking: null,
    operation: 'push',
  });
  await expect(f.api().prepareRemote('pull')).rejects.toThrow(/先明確取得/);
  await expect(f.api().prepareRemote('reset')).rejects.toThrow(/不支援/);
});

test('conflicts, detached HEAD and symlinked or altered records cannot be used as plans', async () => {
  const f = await setup();
  const plan = await f.api().prepareRemote('fetch');
  await writeFile(path.join(f.root, '.git/MERGE_HEAD'), plan.head);
  await expect(f.api().prepareRemote('fetch')).rejects.toThrow(/未完成/);
  await rm(path.join(f.root, '.git/MERGE_HEAD'));
  const file = path.join(
    f.root,
    '.git/notes-remote-operations',
    `${plan.id}.json`
  );
  const raw = JSON.parse(await readFile(file, 'utf8'));
  raw.plan.targetRef = 'refs/heads/other';
  await writeFile(file, JSON.stringify(raw));
  await expect(f.api().checkRemotePlan(plan)).rejects.toThrow(/不符/);
  await rm(file);
  await symlink(path.join(f.root, '.git/config'), file);
  await expect(f.api().checkRemotePlan(plan)).rejects.toThrow(/無法讀取/);
  await expect(f.api().remotePlans()).rejects.toThrow(/無法讀取/);
  await expect(f.api().checkRemotePlan({ id: plan.id })).rejects.toThrow(
    /無效/
  );
  await f.git('checkout', '--detach', '-q');
  await expect(f.api().prepareRemote('push')).rejects.toThrow(/分離 HEAD/);
});

test('HTTP preview, recovery listing, stale rejection and cancellation use isolated worker records', async () => {
  const f = await setup();
  const api = createWorkspaceApi({
    root: path.join(f.workspace, 'pages'),
    publicationsRoot: path.join(f.root, 'publications'),
  });
  const server = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const origin = `http://127.0.0.1:${address.port}`;
  const request = async (route: string, data?: unknown) => {
    const response = await fetch(
      `${origin}/api/workspace/git/remote/${route}`,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin },
            body: JSON.stringify(data),
          }
    );
    return { status: response.status, data: await response.json() };
  };
  try {
    expect((await request('plans')).data.plans).toEqual([]);
    const prepared = await request('prepare', { operation: 'push' });
    expect(prepared.status).toBe(200);
    const plan = prepared.data;
    expect((await request('plans')).data.plans).toEqual([plan]);
    expect((await request('check', plan)).status).toBe(200);
    await writeFile(path.join(f.root, 'private-draft.txt'), 'not committed');
    const stale = await request('check', plan);
    expect(stale.status).toBe(409);
    expect(stale.data.error).toMatch(/變更/);
    expect((await request('cancel', plan)).data.state).toBe('cancelled');
    expect((await request('plans')).data.plans).toEqual([]);
    expect((await request('apply', plan)).status).toBe(404);
    const next = await advanceRemote(f);
    const fetchPlan = await request('prepare', { operation: 'fetch' });
    expect(fetchPlan.status).toBe(200);
    const fetched = await request('fetch', fetchPlan.data);
    expect(fetched.status).toBe(200);
    expect(fetched.data).toMatchObject({
      state: 'succeeded',
      result: { commit: next, trackingApplied: true },
    });
    expect((await request('recover-fetch', fetchPlan.data)).data.state).toBe(
      'succeeded'
    );
    expect((await request('plans')).data.plans[0].state).toBe('succeeded');
    expect((await request('pull', fetchPlan.data)).status).toBe(409);
    await rm(path.join(f.root, 'private-draft.txt'));
    const pull = await request('prepare', { operation: 'pull' });
    expect(pull.status).toBe(200);
    const confirmation = { id: pull.data.id, token: pull.data.token };
    expect((await request('pull')).status).toBe(404);
    expect(
      (await request('pull', { ...confirmation, token: '0'.repeat(64) })).status
    ).toBe(409);
    expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(pull.data.head);
    expect(await request('pull', confirmation)).toMatchObject({
      status: 200,
      data: { state: 'succeeded', result: { commit: next } },
    });
    expect(await request('recover-pull', confirmation)).toMatchObject({
      status: 200,
      data: { state: 'succeeded', result: { commit: next } },
    });
    expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(next);
    const registration = await request('setup-preview', {
      name: 'first',
      url: f.remote,
    });
    expect(registration.status).toBe(200);
    expect((await f.git('remote')).split('\n')).not.toContain('first');
    expect((await request('setup', registration.data)).data.configured).toBe(
      true
    );
    const creation = await request('prepare', {
      operation: 'create-branch',
      remote: 'first',
      branch: 'first-note',
    });
    expect(creation.status).toBe(200);
    expect((await request('create-branch', creation.data)).data.state).toBe(
      'succeeded'
    );
    const selection = { remote: 'first', branch: 'first-note' };
    const selected = await request('prepare', {
      operation: 'fetch',
      selection,
    });
    expect(selected.status).toBe(200);
    expect((await request('fetch', selected.data)).data.state).toBe(
      'succeeded'
    );
    const upstream = await request('upstream-preview', selection);
    expect(upstream.status).toBe(200);
    expect((await request('upstream', upstream.data)).data.configured).toBe(
      true
    );
    expect(
      (await f.git('rev-parse', '--abbrev-ref', '@{upstream}')).trim()
    ).toBe('first/first-note');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 25000);

test('a second insteadOf rewrite cannot change the destination behind a frozen preview', async () => {
  const f = await setup();
  await f.git('remote', 'set-url', 'fixture', 'https://first.invalid/repo');
  await f.git(
    'config',
    'url.https://second.invalid/.insteadOf',
    'https://first.invalid/'
  );
  await f.git(
    'config',
    'url.https://third.invalid/.insteadOf',
    'https://second.invalid/'
  );
  const plan = await f.api().prepareRemote('fetch');
  expect(plan.target).toBe('https://second.invalid/repo');
  await expect(f.api().applyRemoteFetch(plan)).rejects.toThrow(/連鎖改寫/);
  expect((await f.api().remotePlans())[0].state).toBe('prepared');
});
