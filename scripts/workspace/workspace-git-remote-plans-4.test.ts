import { readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';
import { advanceRemote, setup } from './workspace-git-remote-plans.fixture';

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
