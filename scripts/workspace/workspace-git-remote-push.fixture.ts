import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach } from 'vitest';
import { createWorkspaceGit } from './workspace-git.mjs';

export const execute = promisify(execFile);

export const roots: string[] = [];

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

export async function setup() {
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

export async function advanceRemote(f: Awaited<ReturnType<typeof setup>>) {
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
