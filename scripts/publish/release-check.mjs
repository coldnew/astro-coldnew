// REL05: suggests none / patch / minor / major from the Conventional Commits
// since the last tag and the CHANGELOG's Unreleased section. Read-only: it
// never tags, pushes or deploys, and prints the same answer for the same SHA.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RANK = { none: 0, patch: 1, minor: 2, major: 3 };
const PATCH_TYPES = new Set(['fix', 'perf', 'revert']);

/** @param {string} subject @param {string} [body] */
export function commitLevel(subject, body = '') {
  const match = /^(\w+)(\([^)]*\))?(!)?:/.exec(subject);
  if (!match) return 'none';
  if (match[3] || /^BREAKING[ -]CHANGE:/m.test(body)) return 'major';
  if (match[1] === 'feat') return 'minor';
  return PATCH_TYPES.has(match[1]) ? 'patch' : 'none';
}

/** @param {string} version e.g. v1.5.0 @param {'patch'|'minor'|'major'} level */
export function nextVersion(version, level) {
  const [major, minor, patch] = version
    .replace(/^v/, '')
    .split('.')
    .map(Number);
  // 0.x: a breaking change bumps minor.
  if (level === 'major' && major === 0) level = 'minor';
  if (level === 'major') return `v${major + 1}.0.0`;
  if (level === 'minor') return `v${major}.${minor + 1}.0`;
  return `v${major}.${minor}.${patch + 1}`;
}

/** Items under `## Unreleased`, up to the next version heading. */
export function unreleasedItems(changelog) {
  const start = changelog.search(/^## Unreleased\s*$/m);
  if (start < 0) return [];
  const rest = changelog.slice(start).split('\n').slice(1);
  const end = rest.findIndex((line) => /^## /.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).filter((line) =>
    /^- /.test(line)
  );
}

/**
 * @param {{ lastTag: string, commits: { sha: string, subject: string, body?: string }[], changelog: string }} input
 */
export function recommendRelease({ lastTag, commits, changelog }) {
  let level = 'none';
  const reasons = [];
  for (const commit of commits) {
    const own = commitLevel(commit.subject, commit.body);
    if (own !== 'none')
      reasons.push(`${own}: ${commit.sha.slice(0, 8)} ${commit.subject}`);
    if (RANK[own] > RANK[level]) level = own;
  }
  const items = unreleasedItems(changelog);
  const problems = [];
  if (level !== 'none' && items.length === 0)
    problems.push('CHANGELOG 的 Unreleased 沒有項目，但有使用者可見的變更。');
  if (level === 'none' && items.length > 0)
    problems.push(
      'Unreleased 有項目，但沒有 feat／fix／perf commit；請確認是否應發版。'
    );
  return {
    level,
    candidate: level === 'none' ? null : nextVersion(lastTag, level),
    lastTag,
    commits: commits.length,
    unreleased: items.length,
    reasons,
    problems,
  };
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const lastTag = git(['describe', '--tags', '--abbrev=0']);
  const log = git(['log', '--format=%H%x1f%s%x1f%b%x1e', `${lastTag}..HEAD`]);
  const commits = log
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [sha, subject, body] = entry.split('\x1f');
      return { sha, subject, body };
    });
  const result = recommendRelease({
    lastTag,
    commits,
    changelog: readFileSync('CHANGELOG.md', 'utf8'),
  });
  console.log(
    `HEAD ${git(['rev-parse', '--short=8', 'HEAD'])}，上一版 ${lastTag}，之後 ${result.commits} 個 commit`
  );
  console.log(
    `建議：${result.level}${result.candidate ? `（候選 ${result.candidate}）` : ''}`
  );
  console.log(`Unreleased 項目：${result.unreleased}`);
  for (const reason of result.reasons) console.log(`  ${reason}`);
  for (const problem of result.problems) console.log(`注意：${problem}`);
  console.log('只是建議：不會建立 tag、push 或部署。');
}
