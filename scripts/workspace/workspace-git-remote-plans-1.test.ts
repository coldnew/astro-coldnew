import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createWorkspaceGit } from './workspace-git.mjs';
import { advanceRemote, setup } from './workspace-git-remote-plans.fixture';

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
