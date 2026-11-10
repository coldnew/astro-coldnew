import { execFile } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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
async function setup(commit = true) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'workspace-git-'));
  roots.push(root);
  const workspace = path.join(root, 'workspace'),
    publications = path.join(root, 'publications/blog');
  await mkdir(path.join(workspace, 'pages/personal'), { recursive: true });
  await mkdir(path.join(publications, 'snapshots'), { recursive: true });
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Test Writer');
  await git('config', 'user.email', 'test@example.invalid');
  const put = async (file: string, text: string) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  };
  const file = 'workspace/pages/personal/中文筆記.mdx';
  await put(
    file,
    '---\ntitle: 中文\nid: stable\n---\n\n<Unknown value={items.map(x => x)} />\n'
  );
  await put('code.ts', 'unrelated');
  await put('workspace/server-settings.json', 'SECRET');
  await put('workspace/data/finance.sqlite', 'DB');
  if (commit) {
    await git('add', '.');
    await git('commit', '-qm', 'Initial notes');
  }
  return {
    root,
    workspace,
    publications,
    git,
    put,
    file,
    reader: createWorkspaceGit({ workspace, publications }),
  };
}

test('source-only status separates staged and working changes and never mutates index or files', async () => {
  const f = await setup();
  await f.put(f.file, 'STAGED\n');
  await f.git('add', '--', f.file);
  await f.put(f.file, 'WORKING\n');
  await f.put('code.ts', 'changed code');
  await f.put('workspace/server-settings.json', 'NEW SECRET');
  await f.put('workspace/data/finance.sqlite', 'NEW DB');
  await f.put(
    'workspace/pages/personal/new.mdx',
    '<Component secret={local} />'
  );
  await f.put('workspace/pages/personal/.env.local', 'NESTED SECRET');
  await f.put('publications/blog/snapshots/new.json', '{"title":"public"}');
  const beforeIndex = await readFile(path.join(f.root, '.git/index'));
  const beforeStatus = await f.git('status', '--porcelain=v1', '-z');
  const result = await f.reader.status();
  expect(result).toMatchObject({ hasHead: true, publicationIncluded: true });
  expect(result.files).toContainEqual({
    path: f.file,
    index: 'M',
    worktree: 'M',
  });
  expect(result.files.map((file: { path: string }) => file.path)).toEqual(
    expect.arrayContaining([
      'workspace/pages/personal/new.mdx',
      'publications/blog/snapshots/new.json',
    ])
  );
  expect(JSON.stringify(result)).not.toMatch(
    /code.ts|server-settings|finance.sqlite|env.local|SECRET/
  );
  const diff = await f.reader.diff(f.file);
  expect(diff.staged).toContain('+STAGED');
  expect(diff.working).toContain('+WORKING');
  expect(
    (await f.reader.diff('workspace/pages/personal/new.mdx')).untracked
  ).toBe('<Component secret={local} />');
  expect(await f.git('status', '--porcelain=v1', '-z')).toBe(beforeStatus);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(beforeIndex);
});

test('historical note source follows rename, preserves raw MDX and does not change Git or disk', async () => {
  const f = await setup();
  const old = (await f.git('rev-parse', 'HEAD')).trim();
  const renamed = 'workspace/pages/personal/新標題.mdx';
  await f.git('mv', '--', f.file, renamed);
  await f.git('commit', '-qm', 'Rename');
  const index = await readFile(path.join(f.root, '.git/index'));
  const head = (await f.git('rev-parse', 'HEAD')).trim();
  const source = await readFile(path.join(f.root, renamed));
  expect(
    await f.reader.noteVersion('personal/新標題.mdx', 'stable', old)
  ).toMatchObject({
    id: old,
    path: f.file,
    title: '中文',
    legacyIdentity: false,
    markdown: '\n<Unknown value={items.map(x => x)} />\n',
  });
  expect(await readFile(path.join(f.root, renamed))).toEqual(source);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect((await f.git('rev-parse', 'HEAD')).trim()).toBe(head);
  await expect(
    f.reader.noteVersion('personal/新標題.mdx', 'other', old)
  ).rejects.toThrow(/身分/);
  await expect(
    f.reader.noteVersion('personal/新標題.mdx', 'stable', '--all')
  ).rejects.toThrow(/版本/);
});

test('historical identity changes, executable frontmatter and symlink versions are refused', async () => {
  const f = await setup();
  const old = (await f.git('rev-parse', 'HEAD')).trim();
  await f.put(f.file, '---\nid: replacement\ntitle: 新筆記\n---\nnew\n');
  await f.git('add', '--', f.file);
  await f.git('commit', '-qm', 'Reuse path');
  await expect(
    f.reader.noteVersion('personal/中文筆記.mdx', 'replacement', old)
  ).rejects.toThrow(/ID/);
  await f.put(f.file, '---js\nthrow new Error("must not run")\n---\nbody\n');
  await f.git('add', '--', f.file);
  await f.git('commit', '-qm', 'Unsupported header');
  const executable = (await f.git('rev-parse', 'HEAD')).trim();
  await rm(path.join(f.root, f.file));
  await symlink('elsewhere.mdx', path.join(f.root, f.file));
  await f.git('add', '--', f.file);
  await f.git('commit', '-qm', 'Link');
  const linked = (await f.git('rev-parse', 'HEAD')).trim();
  await rm(path.join(f.root, f.file));
  await f.put(f.file, '---\nid: replacement\n---\ncurrent\n');
  await expect(
    f.reader.noteVersion('personal/中文筆記.mdx', 'replacement', executable)
  ).rejects.toThrow(/YAML/);
  await expect(
    f.reader.noteVersion('personal/中文筆記.mdx', 'replacement', linked)
  ).rejects.toThrow(/一般筆記/);
});

test('legacy history without ID is explicit and invalid UTF-8 is never silently replaced', async () => {
  const f = await setup();
  // Keep literal CRLF in this historical blob regardless of user Git defaults.
  await f.put('.gitattributes', '*.mdx -text\n');
  await f.put(
    f.file,
    '---\ntitle: Legacy\ncustom: keep\n---\n\n� valid character\r\n<Custom />\r\n'
  );
  await f.git('add', '--', f.file);
  await f.git('commit', '-qm', 'Legacy');
  const old = (await f.git('rev-parse', 'HEAD')).trim();
  await writeFile(path.join(f.root, f.file), Buffer.from([0xff, 0xfe, 0x61]));
  await f.git('add', '--', f.file);
  await f.git('commit', '-qm', 'Invalid bytes');
  const invalid = (await f.git('rev-parse', 'HEAD')).trim();
  await f.put(f.file, '---\nid: stable\n---\ncurrent\n');
  expect(
    await f.reader.noteVersion('personal/中文筆記.mdx', 'stable', old)
  ).toMatchObject({
    legacyIdentity: true,
    title: 'Legacy',
    markdown: '\n� valid character\r\n<Custom />\r\n',
  });
  await expect(
    f.reader.noteVersion('personal/中文筆記.mdx', 'stable', invalid)
  ).rejects.toThrow();
});

test('history follows committed Chinese renames, preserves subject as text and supports deleted paths', async () => {
  const f = await setup();
  const renamed = 'workspace/pages/personal/new title.mdx';
  await f.git('mv', '--', f.file, renamed);
  await f.git('commit', '-qm', 'Rename <script>literal</script>');
  const history = await f.reader.history(renamed);
  expect(
    history.commits.map((commit: { subject: string }) => commit.subject)
  ).toEqual(['Rename <script>literal</script>', 'Initial notes']);
  expect(history.commits[1].path).toBe(f.file);
  expect(
    (await f.reader.commitDiff(renamed, history.commits[1].id)).diff
  ).toContain('<Unknown');
  await expect(f.reader.commitDiff(renamed, '--all')).rejects.toThrow();
  await f.put('code.ts', 'Unrelated new commit');
  await f.git('add', 'code.ts');
  await f.git('commit', '-qm', 'Only code');
  const unrelated = (await f.git('rev-parse', 'HEAD')).trim();
  await expect(f.reader.commitDiff(renamed, unrelated)).rejects.toThrow(
    /單篇歷史/
  );
  await rm(path.join(f.root, renamed));
  expect((await f.reader.status()).files).toContainEqual({
    path: renamed,
    index: ' ',
    worktree: 'D',
  });
  expect((await f.reader.diff(renamed)).working).toContain('deleted file');
  expect((await f.reader.history(renamed)).commits).toEqual(history.commits);
});

test('unborn repositories report untracked text and no history without creating a commit', async () => {
  const f = await setup(false);
  expect((await f.reader.status()).hasHead).toBe(false);
  expect((await f.reader.history(f.file)).commits).toEqual([]);
  expect((await f.reader.diff(f.file)).untracked).toContain('<Unknown');
});

test('remote status distinguishes unborn, detached, unconfigured and missing upstream without revealing URLs', async () => {
  const f = await setup(false);
  expect((await f.reader.status()).remote).toMatchObject({
    state: 'unborn',
    ahead: null,
    behind: null,
  });
  await f.git('add', '.');
  await f.git('commit', '-qm', 'First');
  expect((await f.reader.status()).remote.state).toBe('unconfigured');
  const branch = (await f.git('branch', '--show-current')).trim();
  await f.git(
    'remote',
    'add',
    'origin',
    'https://secret:credential@example.invalid/private.git'
  );
  await f.git('config', `branch.${branch}.remote`, 'origin');
  await f.git('config', `branch.${branch}.merge`, 'refs/heads/main');
  const status = await f.reader.status();
  expect(status.remote).toMatchObject({
    state: 'missing',
    remote: 'origin',
    ahead: null,
    behind: null,
    observation: 'local-tracking',
    scope: 'repository',
  });
  expect(JSON.stringify(status)).not.toMatch(
    /secret|credential|example.invalid/
  );
  await f.git('checkout', '--detach', '-q');
  expect((await f.reader.status()).remote.state).toBe('detached');
});

test('remote counts cover all repository commits, remain local observations, and never fetch or write', async () => {
  const f = await setup();
  const remote = await mkdtemp(path.join(os.tmpdir(), 'workspace-git-bare-'));
  roots.push(remote);
  await f.git('init', '--bare', '-q', remote);
  await f.git('remote', 'add', 'origin', remote);
  const branch = (await f.git('branch', '--show-current')).trim();
  await f.git('push', '-u', 'origin', branch);
  expect((await f.reader.status()).remote).toMatchObject({
    state: 'current',
    ahead: 0,
    behind: 0,
    remote: 'origin',
  });
  const shared = (await f.git('rev-parse', 'HEAD')).trim();
  // A commit outside note roots must still count: push transfers repository history.
  await f.put('code.ts', 'local code commit');
  await f.git('add', 'code.ts');
  await f.git('commit', '-qm', 'Local code');
  expect((await f.reader.status()).remote).toMatchObject({
    state: 'ahead',
    ahead: 1,
    behind: 0,
  });
  const peer = await mkdtemp(path.join(os.tmpdir(), 'workspace-git-peer-'));
  roots.push(peer);
  const peerGit = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: peer })).stdout;
  await peerGit('clone', '-q', '--branch', branch, remote, '.');
  await peerGit('config', 'user.name', 'Peer');
  await peerGit('config', 'user.email', 'peer@example.invalid');
  await writeFile(path.join(peer, 'remote.mdx'), 'Remote only');
  await peerGit('add', '.');
  await peerGit('commit', '-qm', 'Remote note');
  await peerGit('push', 'origin', branch);
  // Opening status cannot discover an unfetched remote change.
  expect((await f.reader.status()).remote.state).toBe('ahead');
  await f.git('fetch', 'origin');
  const index = await readFile(path.join(f.root, '.git/index'));
  const refs = await f.git('show-ref');
  const config = await readFile(path.join(f.root, '.git/config'));
  const fetchHead = await readFile(path.join(f.root, '.git/FETCH_HEAD'));
  expect((await f.reader.status()).remote).toMatchObject({
    state: 'diverged',
    ahead: 1,
    behind: 1,
  });
  expect(await f.git('show-ref')).toBe(refs);
  expect(await readFile(path.join(f.root, '.git/index'))).toEqual(index);
  expect(await readFile(path.join(f.root, '.git/config'))).toEqual(config);
  expect(await readFile(path.join(f.root, '.git/FETCH_HEAD'))).toEqual(
    fetchHead
  );
  // Move only this synthetic branch back to its common ancestor.
  await f.git('update-ref', `refs/heads/${branch}`, shared);
  expect((await f.reader.status()).remote).toMatchObject({
    state: 'behind',
    ahead: 0,
    behind: 1,
  });
});

test('legacy article history stays readable after source migration, while unrelated older paths are bounded', async () => {
  const f = await setup();
  await f.put('src/content/blog/old.mdx', 'Legacy article body');
  await f.git('add', '--', 'src/content/blog/old.mdx');
  await f.git('commit', '-qm', 'Old article');
  const target = 'workspace/pages/personal/migrated.mdx';
  await f.git('mv', '--', 'src/content/blog/old.mdx', target);
  await f.git('commit', '-qm', 'Move source');
  const article = await f.reader.history(target);
  expect(article.commits[1].path).toBe('src/content/blog/old.mdx');
  expect(
    (await f.reader.commitDiff(target, article.commits[1].id)).diff
  ).toContain('Legacy article body');
  await expect(f.reader.diff('src/content/blog/old.mdx')).rejects.toThrow();
  await f.git('mv', '--', 'code.ts', 'workspace/pages/personal/from-code.mdx');
  await f.git('commit', '-qm', 'Move code');
  const other = await f.reader.history(
    'workspace/pages/personal/from-code.mdx'
  );
  expect(other.notice).toMatch(/已停止/);
  expect(other.commits).toHaveLength(1);
});

test('page identity is checked without source recovery or executable frontmatter', async () => {
  const f = await setup();
  await f.put('workspace/pages/.move.json', '{"unsupported":"preserve"}');
  expect(await f.reader.pagePath('personal/中文筆記.mdx', 'stable')).toBe(
    f.file
  );
  expect(
    await readFile(path.join(f.workspace, 'pages/.move.json'), 'utf8')
  ).toBe('{"unsupported":"preserve"}');
  await expect(
    f.reader.pagePath('personal/中文筆記.mdx', 'replacement')
  ).rejects.toThrow(/身分/);
  await f.put(
    f.file,
    '---javascript\n({id:"stable", run:globalThis.__gitExecuted=true})\n---\nBody'
  );
  await expect(
    f.reader.pagePath('personal/中文筆記.mdx', 'stable')
  ).rejects.toThrow(/身分/);
  expect(
    (globalThis as unknown as Record<string, unknown>).__gitExecuted
  ).toBeUndefined();
});

test('path traversal, non-sources, symlinks, binary data and oversized text have explicit boundaries', async () => {
  const f = await setup();
  for (const value of [
    '../code.ts',
    '/etc/passwd',
    'code.ts',
    'workspace/pages/../server-settings.json',
    'workspace/pages/personal/.env.local',
    'workspace/data/finance.sqlite',
  ])
    await expect(f.reader.diff(value)).rejects.toThrow();
  await symlink(
    path.join(f.root, 'workspace/server-settings.json'),
    path.join(f.workspace, 'pages/personal/link.mdx')
  );
  await expect(
    f.reader.diff('workspace/pages/personal/link.mdx')
  ).rejects.toThrow(/一般來源/);
  await symlink(
    path.join(f.workspace, 'data'),
    path.join(f.workspace, 'pages/private-data')
  );
  await expect(
    f.reader.diff('workspace/pages/private-data/finance.sqlite')
  ).rejects.toThrow();
  await f.put('workspace/pages/personal/binary.png', '\0\u0001');
  expect(
    (await f.reader.diff('workspace/pages/personal/binary.png')).untracked
  ).toMatch(/二進位/);
  await f.put('workspace/pages/personal/huge.mdx', 'x'.repeat(512 * 1024 + 1));
  await expect(
    f.reader.diff('workspace/pages/personal/huge.mdx')
  ).rejects.toThrow(/上限/);
});

test('missing and non-Git workspaces are not initialized, and separate publication repositories stay separate', async () => {
  const f = await setup();
  const plain = path.join(f.root, 'outside');
  await mkdir(plain);
  // A directory inside this repository still belongs to it. Use another root.
  const external = await mkdtemp(path.join(os.tmpdir(), 'workspace-no-git-'));
  roots.push(external);
  const reader = createWorkspaceGit({
    workspace: external,
    publications: f.publications,
  });
  await expect(reader.status()).rejects.toThrow(/尚未位於/);
  await expect(
    readFile(path.join(external, '.git/HEAD'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(
    createWorkspaceGit({
      workspace: path.join(external, 'missing'),
      publications: f.publications,
    }).status()
  ).rejects.toThrow(/不存在/);
  await execute('rtk', ['proxy', 'git', 'init', '-q', external]);
  expect(
    (
      await createWorkspaceGit({
        workspace: f.workspace,
        publications: external,
      }).status()
    ).publicationIncluded
  ).toBe(false);
});
