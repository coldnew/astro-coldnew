import { lstat } from 'node:fs/promises';
import path from 'node:path';

const raw = {
  env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' },
};
const maxOutputBytes = 16 * 1024 * 1024;

async function statIfPresent(file) {
  try {
    return await lstat(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

/** Verify a pinned candidate before releasing the source transition marker. */
export async function verifyWorkspaceGitPull(command, ctx, plan) {
  const { pull, ref } = plan;
  const run = (args) =>
    command(ctx.root, args, false, { ...raw, maxOutputBytes });
  const onCandidate = async () =>
    (await run(['symbolic-ref', 'HEAD'])).trim() === ref &&
    (await run(['rev-parse', '--verify', 'HEAD'])).trim() === pull.to &&
    (await run(['rev-parse', '--verify', 'HEAD^{tree}'])).trim() ===
      pull.toTree;
  if (!(await onCandidate())) return false;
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
  return onCandidate();
}
