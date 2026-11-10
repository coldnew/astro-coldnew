import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
async function setup(initial = true, commitHooks = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-git-commit-'));
  roots.push(root);
  const workspace = path.join(root, 'workspace'),
    publications = path.join(root, 'publications');
  await mkdir(path.join(workspace, 'pages'), { recursive: true });
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Test Writer');
  await git('config', 'user.email', 'test@example.invalid');
  const put = async (file: string, value: string | Buffer) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), value);
  };
  const file = 'workspace/pages/中文.mdx';
  await put(file, 'Original note\r\n<Unknown value={items.map(x => x)} />\r\n');
  await put('code.ts', 'Original code');
  if (initial) {
    await git('add', '.');
    await git('commit', '-qm', 'Initial');
  }
  return {
    root,
    workspace,
    publications,
    file,
    git,
    put,
    reader: createWorkspaceGit({ workspace, publications, commitHooks }),
  };
}
test('commit uses exactly reviewed disk bytes and preserves unrelated staged work and sources', async () => {
  const f = await setup();
  await f.put(f.file, 'Staged note');
  await f.git('add', '--', f.file);
  const body = 'Working note\r\n<Unknown value={items.map(x => x)} />\r\n';
  await f.put(f.file, body);
  const expectedBlob = (
    await f.git('hash-object', `--path=${f.file}`, f.file)
  ).trim();
  await f.put('code.ts', 'Unrelated staged code');
  await f.git('add', 'code.ts');
  const codeStage = await f.git('show', ':code.ts');
  const beforeIndex = await readFile(path.join(f.root, '.git/index'));
  const plan = await f.reader.prepareCommit([f.file]);
  expect(plan.diff).toContain('Working note');
  expect(plan.diff).not.toContain('Unrelated staged code');
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(beforeIndex);
  const result = await f.reader.applyCommit({
    id: plan.id,
    token: plan.token,
    message: 'Update selected note',
  });
  expect((await f.git('rev-parse', `HEAD:${f.file}`)).trim()).toBe(
    expectedBlob
  );
  expect(await f.git('show', 'HEAD:code.ts')).toBe('Original code');
  expect((await f.git('reflog', '-1', '--format=%H', 'HEAD')).trim()).toBe(
    result.commit
  );
  expect(await f.git('show', ':code.ts')).toBe(codeStage);
  expect(await readFile(path.join(f.root, f.file), 'utf8')).toBe(body);
  expect(
    await f.reader.applyCommit({
      id: plan.id,
      token: plan.token,
      message: 'Update selected note',
    })
  ).toMatchObject({ commit: result.commit, replayed: true });
  expect((await f.git('rev-list', '--count', 'HEAD')).trim()).toBe('2');
  expect(await f.reader.pendingCommits()).toEqual([]);
});

test.each([
  'source',
  'index',
  'head',
])('a changed %s refuses the old confirmation before mutation', async (kind) => {
  const f = await setup();
  await f.put(f.file, 'Selected');
  const plan = await f.reader.prepareCommit([f.file]);
  if (kind === 'source') await f.put(f.file, 'Newer note');
  else {
    await f.put('code.ts', 'External');
    await f.git('add', 'code.ts');
    if (kind === 'head') await f.git('commit', '-qm', 'External');
  }
  const index = await readFile(path.join(f.root, '.git/index')),
    head = await f.git('rev-parse', 'HEAD');
  await expect(
    f.reader.applyCommit({
      id: plan.id,
      token: plan.token,
      message: 'Old preview',
    })
  ).rejects.toThrow(/變更/);
  expect(await f.git('rev-parse', 'HEAD')).toBe(head);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
});

test('unborn commits, binary additions and deletions keep exact selected scope', async () => {
  const f = await setup(false);
  await f.put('workspace/pages/image.png', Buffer.from([0, 1, 2, 3]));
  const plan = await f.reader.prepareCommit([
    f.file,
    'workspace/pages/image.png',
  ]);
  await f.reader.applyCommit({
    id: plan.id,
    token: plan.token,
    message: 'Initial sources',
  });
  expect(
    (await f.git('ls-tree', '-r', '--name-only', 'HEAD')).trim().split('\n')
  ).toHaveLength(2);
  await rm(path.join(f.root, f.file));
  const deleted = await f.reader.prepareCommit([f.file]);
  await f.reader.applyCommit({
    id: deleted.id,
    token: deleted.token,
    message: 'Remove selected note',
  });
  expect(await f.git('ls-tree', '-r', '--name-only', 'HEAD')).not.toContain(
    '中文'
  );
});

test('sensitive paths and merges are refused, and source loss never becomes an unreviewed deletion', async () => {
  const f = await setup();
  await f.put('workspace/server-settings.json', 'SECRET');
  for (const paths of [
    ['code.ts'],
    ['workspace/server-settings.json'],
    ['../code.ts'],
    [f.file, f.file],
  ])
    await expect(f.reader.prepareCommit(paths)).rejects.toThrow();
  await f.put(f.file, 'Review');
  const plan = await f.reader.prepareCommit([f.file]);
  await rm(path.join(f.root, f.file));
  await expect(
    f.reader.applyCommit({
      id: plan.id,
      token: plan.token,
      message: 'No deletion',
    })
  ).rejects.toThrow(/來源已變更/);
  await writeFile(
    path.join(f.root, '.git/MERGE_HEAD'),
    (await f.git('rev-parse', 'HEAD')).trim()
  );
  await expect(f.reader.prepareCommit([f.file])).rejects.toThrow(/未完成/);
});

test('selected rename pairs commit both paths and retain unrelated staging', async () => {
  const f = await setup();
  const next = 'workspace/pages/新標題 with space.mdx';
  await f.git('mv', '--', f.file, next);
  await f.put('code.ts', 'Keep staged');
  await f.git('add', 'code.ts');
  const plan = await f.reader.prepareCommit([f.file, next]);
  expect(plan.diff).toContain('rename');
  await f.reader.applyCommit({
    id: plan.id,
    token: plan.token,
    message: 'Rename note',
  });
  const tree = await f.git('ls-tree', '-r', '--name-only', 'HEAD');
  expect(tree).toContain('space.mdx');
  expect(await f.git('show', ':code.ts')).toBe('Keep staged');
  expect(await f.git('show', 'HEAD:code.ts')).toBe('Original code');
});

test('a ref switch interrupted before index acknowledgement is reconciled explicitly without another commit', async () => {
  const f = await setup(true, {
    afterRef: async () => {
      throw new Error('Lost acknowledgement');
    },
  });
  await f.put(f.file, 'Captured body');
  await f.put('code.ts', 'Staged external');
  await f.git('add', 'code.ts');
  const plan = await f.reader.prepareCommit([f.file]);
  await expect(
    f.reader.applyCommit({
      id: plan.id,
      token: plan.token,
      message: 'Interrupted',
    })
  ).rejects.toMatchObject({ code: 'WORKSPACE_GIT_COMMIT_UNCONFIRMED' });
  const newHead = (await f.git('rev-parse', 'HEAD')).trim();
  const restarted = createWorkspaceGit({
    workspace: f.workspace,
    publications: f.publications,
  });
  expect(await restarted.pendingCommits()).toEqual([
    expect.objectContaining({
      id: plan.id,
      commit: newHead,
      refMatches: true,
      indexMatches: false,
    }),
  ]);
  await f.put(f.file, 'New input after commit');
  expect(
    await restarted.recoverCommit({ id: plan.id, token: plan.token })
  ).toMatchObject({ state: 'committed', commit: newHead });
  expect(await f.git('show', ':code.ts')).toBe('Staged external');
  expect(await f.git('show', `:${f.file}`)).toBe('Captured body');
  expect(await readFile(path.join(f.root, f.file), 'utf8')).toBe(
    'New input after commit'
  );
  expect((await f.git('rev-list', '--count', 'HEAD')).trim()).toBe('2');
  expect(await restarted.pendingCommits()).toEqual([]);
});

test('a failure before ref switch can be cancelled without changing HEAD or index', async () => {
  const f = await setup(true, {
    beforeRef: async () => {
      throw new Error('Stopped before ref');
    },
  });
  await f.put(f.file, 'Captured body');
  const plan = await f.reader.prepareCommit([f.file]);
  const head = await f.git('rev-parse', 'HEAD'),
    index = await readFile(path.join(f.root, '.git/index'));
  await expect(
    f.reader.applyCommit({
      id: plan.id,
      token: plan.token,
      message: 'Cancelled',
    })
  ).rejects.toThrow(/尚未全部確認/);
  expect(
    await f.reader.recoverCommit({ id: plan.id, token: plan.token })
  ).toMatchObject({ state: 'cancelled' });
  expect(await f.git('rev-parse', 'HEAD')).toBe(head);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
});

test('manual review after a later ref change only releases owned locks and never rewrites the external HEAD or index', async () => {
  const f = await setup(true, {
    afterRef: async () => {
      throw new Error('Pause after commit');
    },
  });
  await f.put(f.file, 'Selected');
  const plan = await f.reader.prepareCommit([f.file]);
  await expect(
    f.reader.applyCommit({ id: plan.id, token: plan.token, message: 'First' })
  ).rejects.toThrow();
  const head = (await f.git('rev-parse', 'HEAD')).trim();
  const tree = (await f.git('rev-parse', 'HEAD^{tree}')).trim();
  const external = (
    await f.git('commit-tree', tree, '-p', head, '-m', 'External')
  ).trim();
  await f.git('update-ref', 'HEAD', external, head);
  const index = await readFile(path.join(f.root, '.git/index'));
  const [pending] = await f.reader.pendingCommits();
  await expect(
    f.reader.recoverCommit({ id: pending.id, token: pending.token })
  ).rejects.toThrow(/其他操作/);
  await expect(
    f.reader.dismissCommit({
      id: pending.id,
      token: pending.token,
      expectedRef: pending.ref,
      expectedHead: head,
      expectedIndex: pending.index,
    })
  ).rejects.toThrow(/檢視後變更/);
  await f.reader.dismissCommit({
    id: pending.id,
    token: pending.token,
    expectedRef: pending.ref,
    expectedHead: pending.head,
    expectedIndex: pending.index,
  });
  expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(external);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await f.reader.pendingCommits()).toEqual([]);
});

test('SIGKILL after the branch switch retains an explicit recoverable index and creates no duplicate commit', async () => {
  const f = await setup();
  await f.put(f.file, 'Crash captured source');
  const plan = await f.reader.prepareCommit([f.file]);
  const marker = path.join(f.root, 'ready');
  const child = spawn(
    'rtk',
    [
      'proxy',
      process.execPath,
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `
    import {writeFile} from 'node:fs/promises';
    import {createWorkspaceGit} from './scripts/workspace-git.mjs';
    const reader=createWorkspaceGit({workspace:${JSON.stringify(f.workspace)},publications:${JSON.stringify(f.publications)},commitHooks:{afterRef:async()=>{
      await writeFile(${JSON.stringify(marker)},JSON.stringify({pid:process.pid}));
      await new Promise(()=>setInterval(()=>{},1000));
    }}});
    await reader.applyCommit(${JSON.stringify({ id: plan.id, token: plan.token, message: 'Crash confirmed' })});
  `,
    ],
    { cwd: process.cwd(), detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let errors = '';
  child.stderr.on('data', (chunk) => {
    errors += chunk;
  });
  const exited = new Promise<void>((resolve) =>
    child.once('exit', () => resolve())
  );
  if (!child.pid) throw new Error('Failed to start commit writer');
  const writerPid = child.pid;
  try {
    let actualPid = 0;
    for (let attempt = 0; ; attempt++) {
      try {
        actualPid = JSON.parse(await readFile(marker, 'utf8')).pid;
        break;
      } catch {}
      if (attempt > 100 || child.exitCode !== null)
        throw new Error(errors || 'Writer did not switch ref');
      await delay(50);
    }
    process.kill(-writerPid, 'SIGKILL');
    await exited;
    for (let attempt = 0; ; attempt++) {
      try {
        process.kill(actualPid, 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') break;
        throw error;
      }
      if (attempt > 200) throw new Error('Writer still alive');
      await delay(10);
    }
    const restarted = createWorkspaceGit({
      workspace: f.workspace,
      publications: f.publications,
    });
    const [pending] = await restarted.pendingCommits();
    expect(pending).toMatchObject({
      id: plan.id,
      refMatches: true,
      indexMatches: false,
    });
    await restarted.recoverCommit({ id: plan.id, token: plan.token });
    expect(await restarted.pendingCommits()).toEqual([]);
    expect((await f.git('rev-list', '--count', 'HEAD')).trim()).toBe('2');
    expect(await f.git('show', `HEAD:${f.file}`)).toBe('Crash captured source');
    expect(await readFile(path.join(f.root, f.file), 'utf8')).toBe(
      'Crash captured source'
    );
    await expect(
      readFile(path.join(f.root, '.git/HEAD.lock'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(
      readFile(path.join(f.root, '.git/index.lock'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(-writerPid, 'SIGKILL');
      await exited;
    }
  }
});
