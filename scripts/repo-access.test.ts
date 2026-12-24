import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  checkRepoFolders,
  checkRepoPath,
  cleanOrigin,
  createRepoCache,
  createRepoTools,
  resolveLocalRepo,
  validateRemoteUrl,
} from './repo-access.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
      ),
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 't@example.com',
    },
  }).toString();

let home: string;
let allowed: string;
let repo: string;
let outside: string;

async function makeRepo(dir: string, files: Record<string, string>) {
  await mkdir(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), text);
  }
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'init');
}

beforeAll(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), 'repo-access-'));
  allowed = path.join(home, 'Workspace');
  repo = path.join(allowed, 'app');
  outside = path.join(home, 'secret');
  await makeRepo(repo, {
    'README.md': '# App\nA small app.\n',
    'package.json': '{"name":"app"}\n',
    'src/server.js':
      'import { db } from "./db.js";\nexport const serve = () => db();\n',
    'src/db.js': 'export const db = () => 1;\n',
    'src/deep/a/b/c.js': 'x\n',
  });
  git(
    repo,
    'remote',
    'add',
    'origin',
    'https://user:token@github.com/me/app.git'
  );
  await makeRepo(outside, { 'key.txt': 'secret\n' });
  // A symlink inside the allowed folder that points out of it.
  await symlink(outside, path.join(allowed, 'link-out'));
});
afterAll(async () => {
  await rm(home, { recursive: true, force: true });
});

describe('local repository guard', () => {
  const folders = ['~/Workspace'];
  test('the notes workspace is never readable as a repository', async () => {
    const notes = path.join(repo, 'workspace');
    await makeRepo(notes, { 'pages/private.mdx': 'secret\n' });
    for (const target of [
      '~/Workspace/app/workspace',
      '~/Workspace/app/workspace/pages',
    ])
      await expect(
        resolveLocalRepo(target, { folders, home, denied: [notes] })
      ).rejects.toMatchObject({ code: 'repo_forbidden' });
    // The repository around it still opens.
    expect(
      await resolveLocalRepo('~/Workspace/app', {
        folders,
        home,
        denied: [notes],
      })
    ).toMatch(/app$/);
    await rm(notes, { recursive: true, force: true });
  });
  test('resolves a repository inside an allowed folder, from a sub-folder too', async () => {
    const real = await resolveLocalRepo('~/Workspace/app/src', {
      folders,
      home,
    });
    expect(real.endsWith(`${path.sep}app`)).toBe(true);
  });
  test('rejects paths outside the allowlist, traversal and symlink escape', async () => {
    await expect(
      resolveLocalRepo(outside, { folders, home })
    ).rejects.toMatchObject({ code: 'repo_forbidden' });
    await expect(
      resolveLocalRepo('~/Workspace/../secret', { folders, home })
    ).rejects.toMatchObject({ code: 'repo_forbidden' });
    await expect(
      resolveLocalRepo('~/Workspace/link-out', { folders, home })
    ).rejects.toMatchObject({ code: 'repo_forbidden' });
    await expect(
      resolveLocalRepo('relative/app', { folders, home })
    ).rejects.toThrow('絕對路徑');
    await expect(
      resolveLocalRepo('~/Workspace/app', { folders: [], home })
    ).rejects.toMatchObject({ code: 'repo_forbidden' });
  });
  test('a repository whose top level is above the allowed folder is refused', async () => {
    await expect(
      resolveLocalRepo('~/Workspace/app/src', {
        folders: ['~/Workspace/app/src'],
        home,
      })
    ).rejects.toMatchObject({ code: 'repo_forbidden' });
  });
  test('folders setting accepts only absolute or ~ paths', () => {
    expect(
      checkRepoFolders(['~/Workspace', '/srv/code', '~/Workspace'])
    ).toEqual(['~/Workspace', '/srv/code']);
    expect(() => checkRepoFolders(['code'])).toThrow();
    expect(() => checkRepoFolders('~/Workspace')).toThrow();
  });
});

describe('remote URL validation', () => {
  test('accepts public https Git URLs', () => {
    expect(validateRemoteUrl('https://github.com/tt-a1i/archify.git')).toBe(
      'https://github.com/tt-a1i/archify.git'
    );
    expect(validateRemoteUrl('https://GitLab.com/group/sub/proj/')).toBe(
      'https://gitlab.com/group/sub/proj'
    );
  });
  test.each([
    'http://github.com/a/b',
    'git@github.com:a/b.git',
    'ssh://github.com/a/b',
    'file:///etc',
    'ext::sh -c touch% /tmp/x',
    'https://user:pw@github.com/a/b',
    'https://github.com/a/b?x=1',
    'https://localhost/a/b',
    'https://127.0.0.1/a/b',
    'https://192.168.1.5/a/b',
    'https://[::1]/a/b',
    'https://intranet/a/b',
    'https://github.com/a/../b',
    'https://github.com/a/b;rm',
  ])('rejects %s', (url) => {
    expect(() => validateRemoteUrl(url)).toThrow();
  });
  test('origins lose credentials', () => {
    expect(cleanOrigin('https://user:token@github.com/me/app.git')).toBe(
      'https://github.com/me/app.git'
    );
    expect(cleanOrigin('/srv/git/app')).toBe('');
  });
  test('repository paths stay relative', () => {
    expect(checkRepoPath('./src/a.js')).toBe('src/a.js');
    for (const bad of ['/etc/passwd', '../x', 'a/../../b', 'a\0b'])
      expect(() => checkRepoPath(bad)).toThrow();
  });
});

describe('repository tools', () => {
  const tools = () =>
    createRepoTools({
      settings: async () => ({
        repoFolders: ['~/Workspace'],
        repoRemote: true,
      }),
      cache: createRepoCache({ dir: path.join(home, 'cache') }),
      home,
    });
  test('inspect_repo lists the committed tree, README, manifests and history', async () => {
    const result = await tools().run(
      'inspect_repo',
      { repo: '~/Workspace/app', depth: 2 },
      {}
    );
    expect(result).toMatchObject({
      repo: '~/Workspace/app',
      kind: 'local',
      origin: 'https://github.com/me/app.git',
      files: 5,
      manifests: { 'package.json': '{"name":"app"}\n' },
    });
    expect(result.revision).toMatch(/^[a-f0-9]{40}$/);
    expect(result.tree).toContain('src/server.js');
    expect(result.tree).toContain('src/deep/ (1 個檔案未展開)');
    expect(result.readme).toContain('A small app.');
    expect(result.recentCommits[0]).toMatch(/init$/);
  });
  test('read_repo_file reads committed bytes with line numbers, not the working tree', async () => {
    await writeFile(path.join(repo, 'src/db.js'), 'uncommitted\n');
    const result = await tools().run(
      'read_repo_file',
      { repo: '~/Workspace/app', path: 'src/server.js', start_line: 2 },
      {}
    );
    expect(result.text).toBe('2| export const serve = () => db();\n');
    const db = await tools().run(
      'read_repo_file',
      { repo: '~/Workspace/app', path: 'src/db.js' },
      {}
    );
    expect(db.text).toBe('1| export const db = () => 1;\n');
    git(repo, 'checkout', '--', 'src/db.js');
  });
  test('tools report errors to the model instead of throwing', async () => {
    const run = tools().run;
    expect(
      await run('read_repo_file', { repo: '~/Workspace/app', path: '../x' }, {})
    ).toMatchObject({ error: expect.stringContaining('相對路徑') });
    expect(await run('inspect_repo', { repo: outside }, {})).toMatchObject({
      code: 'repo_forbidden',
    });
    expect(
      await run('inspect_repo', { repo: 'http://github.com/a/b' }, {})
    ).toMatchObject({ error: expect.stringContaining('https') });
  });
  test('remote repositories can be turned off', async () => {
    const off = createRepoTools({
      settings: async () => ({ repoRemote: false }),
      cache: createRepoCache({ dir: path.join(home, 'cache') }),
      home,
    });
    expect(
      await off.run('inspect_repo', { repo: 'https://github.com/a/b' }, {})
    ).toMatchObject({ code: 'repo_remote_disabled' });
  });
  test('clone_repo checks out a temporary tree and removes it after the answer', async () => {
    const tools = createRepoTools({
      settings: async () => ({ repoRemote: true }),
      cache: createRepoCache({
        dir: path.join(home, 'checkout-test-cache'),
        allowFile: true,
      }),
      home,
    });
    const context: { checkouts?: string[] } = {};
    const url = `file://${repo}`;
    const result = await tools.run('clone_repo', { repo: url }, context);
    expect(result).toMatchObject({
      repo: url,
      checkout: 'temporary',
      files: 5,
    });
    const dir = context.checkouts?.[0];
    if (!dir) throw new Error('checkout directory missing');
    expect(await readdir(path.join(dir, 'repo'))).toContain('README.md');
    const read = await tools.run(
      'read_repo_file',
      { repo: url, path: 'README.md' },
      context
    );
    expect(read.text).toContain('A small app.');
    await tools.cleanup(context);
    await expect(readdir(dir)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('clone cache', () => {
  const remote = () => `file://${repo}`;
  test('shallow clones without checkout, reuses, evicts and clears', async () => {
    const dir = path.join(home, 'clones');
    let clock = 1000;
    const cache = createRepoCache({
      dir,
      allowFile: true,
      maxRepos: 1,
      now: () => clock,
    });
    const first = await cache.get(remote());
    expect(git(first, 'rev-parse', '--is-shallow-repository').trim()).toBe(
      'true'
    );
    // No working tree: nothing from the repository is ever checked out.
    expect((await readdir(first)).sort()).toEqual(['.git']);
    // No hooks were copied in.
    expect(await readdir(path.join(first, '.git'))).not.toContain('hooks');
    clock += 1000;
    expect(await cache.get(remote())).toBe(first);
    expect((await cache.info()).count).toBe(1);
    // A second repository evicts the least recently used one.
    const other = path.join(allowed, 'other');
    await makeRepo(other, { 'a.txt': 'a\n' });
    await cache.get(`file://${other}`);
    expect((await cache.info()).repos.map((item) => item.url)).toEqual([
      `file://${other}`,
    ]);
    expect((await cache.clear()).count).toBe(0);
  });
  test('a clone over the size limit is removed and reported', async () => {
    const dir = path.join(home, 'small');
    const cache = createRepoCache({ dir, allowFile: true, maxBytes: 1024 });
    await expect(cache.get(remote())).rejects.toMatchObject({
      code: 'repo_too_large',
    });
    expect((await cache.info()).count).toBe(0);
    expect(
      (await readdir(dir)).filter((name) => name.endsWith('.tmp'))
    ).toEqual([]);
  });
  test('file:// is refused unless the cache allows it (tests only)', async () => {
    const cache = createRepoCache({ dir: path.join(home, 'nofile') });
    await expect(cache.get(remote())).rejects.toMatchObject({
      code: 'repo_clone_failed',
    });
  });
  test('a clone that takes too long is stopped', async () => {
    const cache = createRepoCache({
      dir: path.join(home, 'slow'),
      allowFile: true,
      timeoutMs: 1,
    });
    await expect(cache.get(remote())).rejects.toMatchObject({
      code: 'repo_timeout',
    });
  });
});
