import { spawn } from 'node:child_process';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from 'vitest';
import {
  advanceRemote,
  execute,
  setup,
} from './workspace-git-remote-push.fixture';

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
