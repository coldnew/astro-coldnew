import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export function parseVersion(value) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
  )
    throw new Error(
      'Expected exact MAJOR.MINOR.PATCH (no v prefix or prerelease).'
    );
  const parts = value.split('.').map(Number);
  if (!parts.every(Number.isSafeInteger))
    throw new Error('Version component exceeds safe integer range.');
  return parts;
}
export function git(root, ...args) {
  return execFileSync('rtk', ['proxy', 'git', ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
export function readPackageVersion(root) {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(
    readFileSync(path.join(root, 'package-lock.json'), 'utf8')
  );
  parseVersion(pkg.version);
  if (
    lock.version !== pkg.version ||
    lock.packages?.['']?.version !== pkg.version
  )
    throw new Error(
      'package.json and both package-lock.json root versions must match.'
    );
  return pkg.version;
}
export function isDirty(root) {
  return Boolean(
    git(root, 'status', '--porcelain', '--untracked-files=normal')
  );
}
/** Exact annotated tags only. Missing Git is an explicitly unknown development build. */
export function resolveBuildVersion(
  root,
  { releaseTag, builtAt = new Date().toISOString(), deployId } = {}
) {
  const sourceVersion = readPackageVersion(root);
  let commit = null;
  let dirty = null;
  let tags = [];
  try {
    commit = git(root, 'rev-parse', '--verify', 'HEAD');
    dirty = isDirty(root);
    tags = git(root, 'tag', '--points-at', 'HEAD').split('\n').filter(Boolean);
  } catch {
    if (releaseTag)
      throw new Error('Release verification requires Git metadata.');
  }
  const exact = tags.filter(
    (tag) =>
      tag === `v${sourceVersion}` &&
      git(root, 'cat-file', '-t', `refs/tags/${tag}`) === 'tag'
  );
  const tag = !dirty && dirty !== null && exact.length === 1 ? exact[0] : null;
  if (releaseTag && (releaseTag !== `v${sourceVersion}` || tag !== releaseTag))
    throw new Error(
      'Release requires a clean exact annotated tag matching package/lock versions.'
    );
  return {
    version: tag
      ? sourceVersion
      : `${sourceVersion}-dev.${commit?.slice(0, 12) ?? 'unknown'}${dirty ? '.dirty' : ''}`,
    sourceVersion,
    tag,
    commit,
    dirty,
    builtAt,
    channel: tag ? 'release' : 'development',
    ...(deployId ? { deployId } : {}),
  };
}
