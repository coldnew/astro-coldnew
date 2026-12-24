// @ts-check
/**
 * SRV01: which code the notes server is running, and what changed since the
 * last version it ran. Recorded at start in a small JSON file that survives
 * restarts; the same commit restarting adds nothing. Only code counts: the
 * workspace, posts, builds and docs are left out. Reads Git only, never the
 * network, and keeps no diff, paths or private content.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { atomicJson } from './content/atomic-json.mjs';

const run = promisify(execFile);

/** Git pathspecs for "code": everything but content, data, builds and docs. */
export const CODE_PATHS = [
  '.',
  ':(exclude)workspace',
  ':(exclude)src/content',
  ':(exclude)dist',
  ':(exclude)dist-notes',
  ':(exclude).generated',
  ':(exclude)docs',
  ':(exclude)*.md',
];
const MAX_CHANGES = 50;

/**
 * @typedef {{ commit: string, subject: string }} Change
 * @typedef {{
 *   commit: string | null, dirty: boolean, startedAt: string,
 *   previous: string | null, changes: Change[], complete: boolean,
 *   reason: string, observedAt: string | null
 * }} ServerVersion
 */

/**
 * @param {{ repo: string, file: string, now?: Date }} options
 * @returns {Promise<ServerVersion>}
 */
export async function observeServerVersion({ repo, file, now = new Date() }) {
  const git = async (/** @type {string[]} */ ...args) =>
    (await run('git', ['-C', repo, ...args], { maxBuffer: 1 << 20 })).stdout;
  const startedAt = now.toISOString();
  /** @type {ServerVersion | null} */
  let saved = null;
  let damaged = false;
  try {
    const value = JSON.parse(await readFile(file, 'utf8'));
    if (value && typeof value === 'object') saved = value;
    else damaged = true;
  } catch (error) {
    damaged = /** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT';
  }
  let commit = null;
  let dirty = false;
  try {
    commit = (await git('rev-parse', 'HEAD')).trim();
    dirty = Boolean(
      (
        await git(
          'status',
          '--porcelain',
          '--untracked-files=no',
          '--',
          ...CODE_PATHS
        )
      ).trim()
    );
  } catch {
    const result = {
      commit: null,
      dirty: false,
      startedAt,
      previous: saved?.commit ?? null,
      changes: [],
      complete: false,
      reason: '沒有 Git 資訊，無法比較版本。',
      observedAt: saved?.observedAt ?? null,
    };
    return result;
  }
  /** Uncommitted code is reported now, never stored with the comparison. */
  const report = (/** @type {ServerVersion} */ value) =>
    dirty
      ? {
          ...value,
          startedAt,
          dirty,
          complete: false,
          reason: `${value.reason ? `${value.reason} ` : ''}目前執行的程式含有尚未提交的修改，無法完整比較。`,
        }
      : { ...value, startedAt, dirty };
  // The same commit restarting: the earlier comparison still stands.
  if (saved && !damaged && saved.commit === commit) return report(saved);
  const previous = damaged ? null : (saved?.commit ?? null);
  /** @type {Change[]} */
  let changes = [];
  let complete = true;
  let reason = '';
  if (damaged) {
    complete = false;
    reason = '先前的版本紀錄損毀，無法比較；已重新記錄目前版本。';
  } else if (!previous) {
    reason = '第一次記錄版本。';
  } else if (previous !== commit) {
    let linear = false;
    try {
      await git('merge-base', '--is-ancestor', previous, commit);
      linear = true;
    } catch {}
    if (!linear) {
      complete = false;
      reason =
        '上一個版本不在目前的歷史中（歷史改寫或切換分支），無法完整比較。';
    } else {
      const log = await git(
        'log',
        '--no-merges',
        `--max-count=${MAX_CHANGES + 1}`,
        '--format=%h%x00%s',
        `${previous}..${commit}`,
        '--',
        ...CODE_PATHS
      );
      changes = log
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [hash, subject] = line.split('\0');
          return { commit: hash, subject: subject ?? '' };
        });
      if (changes.length > MAX_CHANGES) {
        changes = changes.slice(0, MAX_CHANGES);
        complete = false;
        reason = `超過 ${MAX_CHANGES} 個程式 commit，只列出最新的 ${MAX_CHANGES} 個。`;
      }
    }
  }
  /** @type {ServerVersion} */
  const result = {
    commit,
    dirty: false,
    startedAt,
    previous,
    changes,
    complete,
    reason,
    observedAt: startedAt,
  };
  await atomicJson(file, result);
  return report(result);
}
