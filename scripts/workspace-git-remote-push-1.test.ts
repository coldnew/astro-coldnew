import { chmod, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import { advanceRemote, setup } from './workspace-git-remote-push.fixture';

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
