import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { onTestFinished } from 'vitest';
import { startApi } from './route-harness';

// Characterization of the Git routes (`git/status`, commits, `git/remote/*`,
// `git/restore/*`, diffs): matching, status codes, bodies and error format as
// seen on the wire, so the routes can move without changing behavior.

export const execute = promisify(execFile);

// Every request here runs Git in worker processes, which is slow under load.
export const GIT_TIMEOUT = 60000;

export const NOTE = '---\nid: stable\ntitle: Note\n---\nFirst line\n';

export const setup = () =>
  startApi({ git: true, files: { 'note.mdx': NOTE, 'other.mdx': 'Other\n' } });

/** A bare repository the workspace tracks as `fixture`. */
export async function addRemote(f: Awaited<ReturnType<typeof setup>>) {
  const remote = await mkdtemp(path.join(os.tmpdir(), 'api-routes-remote-'));
  onTestFinished(() => rm(remote, { recursive: true, force: true }));
  await f.runGit('init', '--bare', '-q', remote);
  await f.runGit('remote', 'add', 'fixture', remote);
  const branch = (await f.runGit('branch', '--show-current')).trim();
  await f.runGit('push', '-q', '-u', 'fixture', branch);
  return { remote, branch };
}

/** Another clone pushes one commit to the remote. */
export async function advanceRemote(remote: string, branch: string) {
  const peer = await mkdtemp(path.join(os.tmpdir(), 'api-routes-peer-'));
  onTestFinished(() => rm(peer, { recursive: true, force: true }));
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: peer })).stdout;
  await git('clone', '-q', '--branch', branch, remote, '.');
  await git('config', 'user.name', 'Peer');
  await git('config', 'user.email', 'peer@example.invalid');
  await writeFile(path.join(peer, 'remote-only.txt'), 'remote');
  await git('add', '.');
  await git('commit', '-qm', 'Remote next');
  await git('push', '-q', 'origin', branch);
  return (await git('rev-parse', 'HEAD')).trim();
}

export const scrubKeys = (value: Record<string, unknown>) =>
  Object.keys(value).sort();
