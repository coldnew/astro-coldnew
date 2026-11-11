import { execFile, spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceGit } from './workspace-git.mjs';

const execute = promisify(execFile);
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'git-push-'));
  roots.push(root);
  const workspace = path.join(root, 'workspace');
  const publications = path.join(root, 'publications');
  const bare = path.join(root, 'upstream.git');
  await mkdir(path.join(workspace, 'pages'), { recursive: true });
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Fixture');
  await git('config', 'user.email', 'fixture@example.invalid');
  await writeFile(
    path.join(root, '.gitignore'),
    '/upstream.git/\n/fork.git/\n'
  );
  await writeFile(
    path.join(workspace, 'pages/note.mdx'),
    '---\nid: stable\n---\n<Unknown value={local} />\n'
  );
  await git('add', '.');
  await git('commit', '-qm', 'Initial');
  await git('init', '--bare', '-q', bare);
  await git('remote', 'add', 'fixture', bare);
  const branch = (await git('branch', '--show-current')).trim();
  await git('push', '-u', 'fixture', branch);
  const old = (await git('rev-parse', 'HEAD')).trim();
  const api = (remoteHooks = {}) =>
    createWorkspaceGit({ workspace, publications, remoteHooks });
  const localCommit = async () => {
    await writeFile(path.join(root, 'code.ts'), 'whole repository history');
    await git('add', 'code.ts');
    await git('commit', '-qm', 'Local next');
    return (await git('rev-parse', 'HEAD')).trim();
  };
  const remoteTip = async (repo = bare) =>
    (await git('--git-dir', repo, 'rev-parse', `refs/heads/${branch}`)).trim();
  return {
    root,
    workspace,
    publications,
    bare,
    branch,
    git,
    old,
    api,
    localCommit,
    remoteTip,
  };
}
async function advanceRemote(f: Awaited<ReturnType<typeof setup>>) {
  const peer = await mkdtemp(path.join(os.tmpdir(), 'push-peer-'));
  roots.push(peer);
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: peer })).stdout;
  await git('clone', '-q', '--branch', f.branch, f.bare, '.');
  await git('config', 'user.name', 'Peer');
  await git('config', 'user.email', 'peer@example.invalid');
  await writeFile(path.join(peer, 'remote.mdx'), 'Remote only');
  await git('add', '.');
  await git('commit', '-qm', 'Remote next');
  await git('push', 'origin', f.branch);
  return (await git('rev-parse', 'HEAD')).trim();
}

test('push honors a distinct pushurl, sends one frozen commit/ref and preserves drafts, index and fetch tracking', async () => {
  const f = await setup();
  const fork = path.join(f.root, 'fork.git');
  await f.git('clone', '--bare', '-q', f.bare, fork);
  await f.git('config', 'remote.fixture.pushurl', fork);
  await f.git('config', 'remote.fixture.mirror', 'true');
  await f.git('config', 'remote.fixture.push', '+refs/heads/*:refs/heads/*');
  await f.git('config', 'push.followTags', 'true');
  const head = await f.localCommit();
  // The fetch source advances independently of the push fork. Its tracking
  // divergence cannot decide whether a push to that fork is fast-forward.
  const upstreamTip = await advanceRemote(f);
  const fetched = await f.api().prepareRemote('fetch');
  expect((await f.api().applyRemoteFetch(fetched)).state).toBe('succeeded');
  await f.git('branch', 'other-local');
  await f.git('tag', '-a', 'extra-tag', '-m', 'Do not send');
  await writeFile(
    path.join(f.workspace, 'pages/note.mdx'),
    'PRIVATE UNCOMMITTED <Unknown />\n'
  );
  const index = await readFile(path.join(f.root, '.git/index'));
  const note = await readFile(path.join(f.workspace, 'pages/note.mdx'));
  const plan = await f.api().prepareRemote('push');
  expect(plan.target).toBe(fork);
  expect(await f.api().applyRemotePush(plan)).toMatchObject({
    state: 'succeeded',
    result: { commit: head, remoteCommit: head, trackingApplied: false },
  });
  expect(await f.remoteTip(fork)).toBe(head);
  expect(await f.remoteTip()).toBe(upstreamTip);
  expect(
    (
      await f.git('--git-dir', fork, 'for-each-ref', '--format=%(refname)')
    ).trim()
  ).toBe(`refs/heads/${f.branch}`);
  expect(
    (await f.git('rev-parse', `refs/remotes/fixture/${f.branch}`)).trim()
  ).toBe(upstreamTip);
  expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(head);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await readFile(path.join(f.workspace, 'pages/note.mdx'))).toEqual(
    note
  );
  await rm(fork, { recursive: true });
  expect((await f.api().applyRemotePush(plan)).state).toBe('succeeded');
});

test('a push to the configured url leaves tracking for an explicit fetch, including after an interrupted sender', async () => {
  const f = await setup();
  const tracking = () =>
    f
      .git('rev-parse', `refs/remotes/fixture/${f.branch}`)
      .then((s) => s.trim());
  const head = await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  expect(await f.api().applyRemotePush(plan)).toMatchObject({
    state: 'succeeded',
    result: { remoteCommit: head, trackingApplied: false },
  });
  // Git 2.56 moves the matching remote-tracking ref during push; it is put back.
  expect(await tracking()).toBe(f.old);

  await writeFile(path.join(f.root, 'code.ts'), 'second local change');
  await f.git('commit', '-qam', 'Second local');
  const next = (await f.git('rev-parse', 'HEAD')).trim();
  const interrupted = await f.api().prepareRemote('push');
  await expect(
    f
      .api({
        afterPush: async () => {
          throw new Error('sender stopped after transfer');
        },
      })
      .applyRemotePush(interrupted)
  ).rejects.toThrow('sender stopped');
  expect(await f.api().recoverRemotePush(interrupted)).toMatchObject({
    state: 'succeeded',
    result: { remoteCommit: next, trackingApplied: false },
  });
  expect(await tracking()).toBe(f.old);
});

test('actual remote divergence is rejected even when local tracking still appears behind the frozen HEAD', async () => {
  const f = await setup();
  await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  const remote = await advanceRemote(f);
  expect(await f.api().applyRemotePush(plan)).toMatchObject({
    state: 'failed',
  });
  expect(await f.remoteTip()).toBe(remote);
  await expect(f.api().applyRemotePush(plan)).rejects.toThrow(/未重送/);
});

test('missing local tracking does not substitute for checking the actual push destination', async () => {
  const f = await setup();
  const head = await f.localCommit();
  await f.git('update-ref', '-d', `refs/remotes/fixture/${f.branch}`);
  const plan = await f.api().prepareRemote('push');
  expect(plan.tracking).toBeNull();
  expect((await f.api().applyRemotePush(plan)).state).toBe('succeeded');
  expect(await f.remoteTip()).toBe(head);
});

test('a concurrent remote advance between observation and send is never overwritten', async () => {
  const f = await setup();
  await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  let remote = '';
  const result = await f
    .api({
      beforePush: async () => {
        remote = await advanceRemote(f);
      },
    })
    .applyRemotePush(plan);
  expect(result).toMatchObject({
    state: 'needs-review',
    result: { remoteCommit: remote },
  });
  expect(await f.remoteTip()).toBe(remote);
  const another = await f.api().prepareRemote('push');
  await expect(f.api().applyRemotePush(another)).rejects.toThrow(
    /先前遠端工作尚未核對/
  );
  const fetch = await f.api().prepareRemote('fetch');
  expect((await f.api().applyRemoteFetch(fetch)).state).toBe('succeeded');
  expect((await f.api().recoverRemotePush(plan)).state).toBe('failed');
  expect(await f.remoteTip()).toBe(remote);
});

test('a remote rejection is persisted and success cannot be inferred from local HEAD', async () => {
  const f = await setup();
  await f.localCommit();
  const hook = path.join(f.bare, 'hooks/pre-receive');
  const attempts = path.join(f.bare, 'attempts');
  await writeFile(hook, `#!/bin/sh\nprintf x >> '${attempts}'\nexit 1\n`);
  await chmod(hook, 0o755);
  const plan = await f.api().prepareRemote('push');
  expect((await f.api().applyRemotePush(plan)).state).toBe('failed');
  expect(await f.remoteTip()).toBe(f.old);
  await expect(f.api().applyRemotePush(plan)).rejects.toThrow(/未重送/);
  expect(await readFile(attempts, 'utf8')).toBe('x');
});

test('an already-present commit is verified without attempting another push', async () => {
  const f = await setup();
  const hook = path.join(f.bare, 'hooks/pre-receive');
  await writeFile(hook, '#!/bin/sh\nexit 1\n');
  await chmod(hook, 0o755);
  const plan = await f.api().prepareRemote('push');
  expect(await f.api().applyRemotePush(plan)).toMatchObject({
    state: 'succeeded',
    result: { remoteCommit: f.old },
  });
});

test('a pushurl change during preflight cannot redirect an already approved push', async () => {
  const f = await setup();
  const fork = path.join(f.root, 'fork.git');
  await f.git('clone', '--bare', '-q', f.bare, fork);
  await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  expect(
    (
      await f
        .api({
          beforePush: async () => {
            await f.git('config', 'remote.fixture.pushurl', fork);
          },
        })
        .applyRemotePush(plan)
    ).state
  ).toBe('failed');
  expect(await f.remoteTip()).toBe(f.old);
  expect(await f.remoteTip(fork)).toBe(f.old);
});

test('an accepted push with temporarily unavailable verification remains unconfirmed until an explicit remote check', async () => {
  const f = await setup();
  const head = await f.localCommit();
  const moved = path.join(f.root, 'fork.git');
  const plan = await f.api().prepareRemote('push');
  const result = await f
    .api({
      afterPush: async () => {
        await rename(f.bare, moved);
      },
    })
    .applyRemotePush(plan);
  expect(result.state).toBe('needs-review');
  await expect(f.api().applyRemotePush(plan)).rejects.toThrow(/未重送/);
  await rename(moved, f.bare);
  expect(await f.api().recoverRemotePush(plan)).toMatchObject({
    state: 'succeeded',
    result: { remoteCommit: head },
  });
});

test('a remotely deleted branch is not silently recreated', async () => {
  const f = await setup();
  await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  await f.git(
    '--git-dir',
    f.bare,
    'update-ref',
    '-d',
    `refs/heads/${f.branch}`
  );
  expect((await f.api().applyRemotePush(plan)).state).toBe('failed');
  expect(
    await f.git('--git-dir', f.bare, 'for-each-ref', '--format=%(refname)')
  ).toBe('');
});

test('a branch deleted after observation is not recreated by the sender', async () => {
  const f = await setup();
  await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  const result = await f
    .api({
      beforePush: async () => {
        await f.git(
          '--git-dir',
          f.bare,
          'update-ref',
          '-d',
          `refs/heads/${f.branch}`
        );
      },
    })
    .applyRemotePush(plan);
  expect(result.state).not.toBe('succeeded');
  expect(
    await f.git('--git-dir', f.bare, 'for-each-ref', '--format=%(refname)')
  ).toBe('');
});

test.each([
  'replace',
  'graft',
])('%s objects cannot disguise a non-fast-forward as an allowed push', async (kind) => {
  const f = await setup();
  const head = await f.localCommit();
  const remote = await advanceRemote(f);
  const fetched = await f.api().prepareRemote('fetch');
  await f.api().applyRemoteFetch(fetched);
  const tree = (await f.git('rev-parse', 'HEAD^{tree}')).trim();
  const replacement = (
    await f.git(
      'commit-tree',
      tree,
      '-p',
      remote,
      '-m',
      'Misleading local parent'
    )
  ).trim();
  if (kind === 'replace') {
    await f.git('replace', head, replacement);
    expect(await f.git('merge-base', '--is-ancestor', remote, head)).toBe('');
  } else
    await writeFile(
      path.join(f.root, '.git/info/grafts'),
      `${head} ${remote}\n`
    );
  const plan = await f.api().prepareRemote('push');
  expect((await f.api().applyRemotePush(plan)).state).toBe('failed');
  expect(await f.remoteTip()).toBe(remote);
});

test('unconfirmed work can be explicitly closed without asserting success or contacting the old destination', async () => {
  const f = await setup();
  await f.localCommit();
  const moved = path.join(f.root, 'fork.git');
  const plan = await f.api().prepareRemote('push');
  expect(
    (
      await f
        .api({
          afterPush: async () => {
            await rename(f.bare, moved);
          },
        })
        .applyRemotePush(plan)
    ).state
  ).toBe('needs-review');
  await f.git('config', 'remote.fixture.pushurl', moved);
  expect((await f.api().recoverRemotePush(plan)).state).toBe('needs-review');
  await expect(f.api().reviewRemotePush(plan)).rejects.toThrow(/明確確認/);
  const reviewed = await f
    .api()
    .reviewRemotePush({ ...plan, acknowledge: true });
  expect(reviewed.state).toBe('reviewed');
  expect(reviewed.message).toMatch(/結果仍未確認/);
  expect((await f.api().remotePlans())[0].state).toBe('reviewed');
  expect(
    (await f.api().reviewRemotePush({ ...plan, acknowledge: true })).state
  ).toBe('reviewed');
  await expect(f.api().applyRemotePush(plan)).rejects.toThrow(/未重送/);
  expect((await f.api().prepareRemote('push')).target).toBe(moved);
});

test.each([
  'beforePush',
  'afterPush',
  'orphanAfterPush',
])('a killed %s is verified remotely without a second push invocation', async (hook) => {
  const f = await setup();
  const head = await f.localCommit();
  const plan = await f.api().prepareRemote('push');
  const marker = path.join(f.root, '.git/push-checkpoint.json');
  const counter = path.join(f.root, '.git/push-invocations');
  const bin = path.join(f.root, '.git/test-bin');
  await mkdir(bin);
  const realGit = (
    await execute('rtk', ['proxy', 'which', 'git'])
  ).stdout.trim();
  const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
  await writeFile(
    path.join(bin, 'git'),
    `#!/bin/sh\ncase " $* " in *" push "*) printf x >> ${quote(counter)};; esac\nexec rtk proxy ${quote(realGit)} "$@"\n`
  );
  await chmod(path.join(bin, 'git'), 0o755);
  const originalPath = process.env.PATH;
  process.env.PATH = `${bin}:${originalPath}`;
  const script = path.join(f.root, '.git/push-harness.mjs');
  await writeFile(
    script,
    `
import { createWorkspaceGit } from ${JSON.stringify(new URL('./workspace-git.mjs', import.meta.url).href)};
import { writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
let input = ''; for await (const chunk of process.stdin) input += chunk;
const args = JSON.parse(input);
const api = createWorkspaceGit({ workspace: args.workspace, publications: args.publications, workerGroup: args.group,
 remoteHooks: { [args.hook === 'orphanAfterPush' ? 'afterPush' : args.hook]: async () => {
   if (args.hook === 'orphanAfterPush') spawn('rtk', ['proxy', process.execPath, '-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
   await writeFile(args.marker, JSON.stringify({pid: process.pid})); await new Promise(() => setInterval(() => {}, 1000));
 } } });
await api.applyRemotePush(args.plan);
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
      publications: f.publications,
      group: child.pid,
      plan,
      marker,
      hook,
    })
  );
  let orphanLive = false;
  try {
    for (let i = 0; ; i++) {
      if (
        await readFile(marker).then(
          () => true,
          () => false
        )
      )
        break;
      if (child.exitCode !== null || child.signalCode !== null || i > 200)
        throw new Error(logs || 'Missing push checkpoint');
      await delay(50);
    }
    expect((await f.api().remotePlans())[0].state).toBe('applying');
    await expect(f.api().recoverRemotePush(plan)).rejects.toThrow(
      /另一個程序|仍在執行/
    );
    if (hook === 'orphanAfterPush') {
      orphanLive = true;
      const { pid } = JSON.parse(await readFile(marker, 'utf8'));
      process.kill(pid, 'SIGKILL');
      await exited;
      await expect(f.api().recoverRemotePush(plan)).rejects.toThrow(
        /工作群組仍在執行/
      );
    }
    process.kill(-child.pid, 'SIGKILL');
    orphanLive = false;
    await exited;
    const pushes = await readFile(counter, 'utf8').catch(() => '');
    expect(pushes).toBe(hook === 'beforePush' ? '' : 'x');
    await expect(f.api().applyRemotePush(plan)).rejects.toThrow(/未重送/);
    const result = await f.api().recoverRemotePush(plan);
    expect(result.state).toBe(hook === 'beforePush' ? 'failed' : 'succeeded');
    expect(await f.remoteTip()).toBe(hook === 'beforePush' ? f.old : head);
    expect(await readFile(counter, 'utf8').catch(() => '')).toBe(pushes);
    expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(head);
  } finally {
    if (orphanLive || (child.exitCode === null && child.signalCode === null)) {
      process.kill(-child.pid, 'SIGKILL');
      await exited;
    }
    process.env.PATH = originalPath;
  }
}, 30000);
