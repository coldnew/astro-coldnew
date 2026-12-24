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
  await writeFile(
    path.join(root, '.gitignore'),
    '/bare repo.git/\n.workspace-writer.sqlite*\n.workspace-transition.json\n'
  );
  await git('add', '.');
  await git('commit', '-qm', 'Initial');
  await git('init', '--bare', '-q', remote);
  await git('remote', 'add', 'fixture', remote);
  const branch = (await git('branch', '--show-current')).trim();
  await git('push', '-u', 'fixture', branch);
  const api = () => createWorkspaceGit({ workspace, publications });
  return { root, workspace, remote, branch, git, api };
}

export async function advanceRemote(
  f: Awaited<ReturnType<typeof setup>>,
  change?: (peer: string) => Promise<void>
) {
  const peer = await mkdtemp(path.join(os.tmpdir(), 'git-fetch-peer-'));
  roots.push(peer);
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: peer })).stdout;
  await git('clone', '-q', '--branch', f.branch, f.remote, '.');
  await git('config', 'user.name', 'Peer');
  await git('config', 'user.email', 'peer@example.invalid');
  await writeFile(
    path.join(peer, 'remote-only.mdx'),
    '<Unknown from="remote" />'
  );
  await change?.(peer);
  await git('add', '.');
  await git('commit', '-qm', 'Remote next');
  await git('push', 'origin', f.branch);
  await git('branch', 'other');
  await git('tag', 'remote-only');
  await git('push', 'origin', 'other', 'refs/tags/remote-only');
  return (await git('rev-parse', 'HEAD')).trim();
}
