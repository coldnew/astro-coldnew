import { execFile } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';
import { createWorkspaceGit } from './workspace-git.mjs';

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
  await writeFile(path.join(root, '.gitignore'), '/bare repo.git/\n');
  await git('add', '.');
  await git('commit', '-qm', 'Initial');
  await git('init', '--bare', '-q', remote);
  await git('remote', 'add', 'fixture', remote);
  const branch = (await git('branch', '--show-current')).trim();
  await git('push', '-u', 'fixture', branch);
  const api = () => createWorkspaceGit({ workspace, publications });
  return { root, workspace, remote, branch, git, api };
}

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

test('fetch preview needs no network or existing tracking object, while push cannot guess a missing destination version', async () => {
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
  await expect(f.api().prepareRemote('push')).rejects.toThrow(/先明確取得/);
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
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
