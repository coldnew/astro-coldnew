// @ts-check
/** @import { GitCommand } from './workspace-git-remote.mjs' */
import { lstat } from 'node:fs/promises';
import path from 'node:path';

const raw = {
  env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' },
};
const maxOutputBytes = 16 * 1024 * 1024;

/** @param {string} file */
async function statIfPresent(file) {
  try {
    return await lstat(file);
  } catch (error) {
    if (
      /** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT' ||
      /** @type {NodeJS.ErrnoException} */ (error).code === 'ENOTDIR'
    )
      return null;
    throw error;
  }
}

/**
 * @typedef {{ path: string, original?: string | null, after?: { mode: string, oid: string } | null }} PullChange
 */

/**
 * Verify a pinned candidate before releasing the source transition marker.
 *
 * @param {GitCommand} command
 * @param {{ root: string, gitDir?: string }} ctx
 * @param {{ ref: string, pull: { to: string, toTree: string, changes: PullChange[] } }} plan
 */
export async function verifyWorkspaceGitPull(command, ctx, plan) {
  const { pull, ref } = plan;
  const run = (/** @type {string[]} */ args) =>
    command(ctx.root, args, false, { ...raw, maxOutputBytes });
  const onCandidate = async () =>
    (await run(['symbolic-ref', 'HEAD'])).trim() === ref &&
    (await run(['rev-parse', '--verify', 'HEAD'])).trim() === pull.to &&
    (await run(['rev-parse', '--verify', 'HEAD^{tree}'])).trim() ===
      pull.toTree;
  const gitDir =
    ctx.gitDir ?? (await run(['rev-parse', '--absolute-git-dir'])).trim();
  const cleanOperation = async () => {
    for (const name of [
      'index.lock',
      'HEAD.lock',
      'MERGE_HEAD',
      'CHERRY_PICK_HEAD',
      'REVERT_HEAD',
      'rebase-apply',
      'rebase-merge',
      'sequencer',
    ]) {
      if (await statIfPresent(path.join(gitDir, name))) return false;
    }
    return true;
  };
  if (!(await onCandidate()) || !(await cleanOperation())) return false;
  const flags = await run(['ls-files', '-v', '-z']);
  if (flags.split('\0').some((row) => row && row[0] !== 'H')) return false;
  if (
    await run([
      'diff-index',
      '--cached',
      '--name-only',
      '--no-ext-diff',
      '--ignore-submodules=none',
      '-z',
      pull.to,
      '--',
    ])
  )
    return false;

  const fold = (/** @type {string} */ value) =>
    value.normalize('NFC').toLowerCase();
  const destinations = new Map(
    pull.changes
      .filter((change) => change.after)
      .map(({ path }) => [fold(path), path])
  );
  for (const change of pull.changes) {
    const removed = change.original ?? (!change.after ? change.path : null);
    if (!removed || destinations.get(fold(removed)) === removed) continue;
    const old = await statIfPresent(path.join(ctx.root, removed));
    if (!old) continue;
    if (
      old.isDirectory() &&
      [...destinations.keys()].some((value) =>
        value.startsWith(`${fold(removed)}/`)
      )
    )
      continue;
    const renamed = destinations.get(fold(removed));
    if (!renamed || !old.isFile()) return false;
    const target = await statIfPresent(path.join(ctx.root, renamed));
    if (!target || target.dev !== old.dev || target.ino !== old.ino)
      return false;
  }

  for (const change of pull.changes) {
    if (!change.after) continue;
    const parts = change.path.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const file = path.join(ctx.root, ...parts.slice(0, i));
      const stat = await statIfPresent(file);
      if (i < parts.length) {
        if (!stat?.isDirectory()) return false;
      } else {
        if (!stat?.isFile() || stat.nlink !== 1) return false;
        if (Boolean(stat.mode & 0o100) !== (change.after.mode === '100755'))
          return false;
        if (
          (await run(['hash-object', '--no-filters', '--', file])).trim() !==
          change.after.oid
        )
          return false;
      }
    }
  }

  if (
    await run([
      '-c',
      'core.fileMode=true',
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
      '--ignore-submodules=none',
    ])
  )
    return false;
  return (await onCandidate()) && (await cleanOperation());
}
