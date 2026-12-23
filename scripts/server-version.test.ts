import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { observeServerVersion } from './server-version.mjs';

let repo: string;
let file: string;
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const commit = async (name: string, text: string, message: string) => {
  await writeFile(path.join(repo, name), text);
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', '--short', 'HEAD');
};
const observe = () => observeServerVersion({ repo, file });

beforeEach(async () => {
  repo = await mkdtemp(path.join(os.tmpdir(), 'server-version-'));
  file = path.join(repo, '.generated', 'server-version.json');
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await writeFile(path.join(repo, '.gitignore'), '.generated/\n');
  await commit('app.mjs', '1', 'feat: first');
});
afterEach(() => rm(repo, { recursive: true, force: true }));

it('records the first start, and a same-version restart adds nothing', async () => {
  const first = await observe();
  expect(first).toMatchObject({ previous: null, changes: [], complete: true });
  expect(first.reason).toBe('第一次記錄版本。');
  const again = await observe();
  expect(again.observedAt).toBe(first.observedAt);
  expect(again.changes).toEqual([]);
});

it('lists code commits since the last version, not docs or workspace ones', async () => {
  const start = (await observe()).commit;
  const code = await commit('app.mjs', '2', 'fix: <b>code</b>');
  await commit('notes.md', 'x', 'docs: notes');
  await commit('workspace-note', 'x', 'chore: other');
  execFileSync('mkdir', ['-p', path.join(repo, 'workspace')]);
  await commit('workspace/ledger.json', '{}', 'finance: backup');
  const next = await observe();
  expect(next.previous).toBe(start);
  expect(next.complete).toBe(true);
  // Subjects stay plain text; the docs and workspace commits are left out.
  expect(next.changes).toEqual([
    { commit: expect.any(String), subject: 'chore: other' },
    { commit: code, subject: 'fix: <b>code</b>' },
  ]);
  // Restarting the same commit keeps that comparison.
  expect((await observe()).changes).toHaveLength(2);
});

it('says the comparison is incomplete for uncommitted code', async () => {
  await observe();
  await writeFile(path.join(repo, 'app.mjs'), 'edited');
  const dirty = await observe();
  expect(dirty).toMatchObject({ dirty: true, complete: false });
  expect(dirty.reason).toContain('尚未提交');
  // The saved record is not marked dirty: a clean restart is complete again.
  git('checkout', '--', 'app.mjs');
  expect(await observe()).toMatchObject({ dirty: false, complete: true });
});

it('says the comparison is incomplete after a history rewrite', async () => {
  await commit('app.mjs', '2', 'feat: second');
  await observe();
  git('reset', '-q', '--hard', 'HEAD~1');
  await commit('app.mjs', '3', 'feat: rewritten');
  const rewritten = await observe();
  expect(rewritten.complete).toBe(false);
  expect(rewritten.reason).toContain('歷史改寫');
  expect(rewritten.changes).toEqual([]);
});

it('starts over from a damaged record, saying so', async () => {
  await observe();
  await writeFile(file, '{not json');
  const result = await observe();
  expect(result).toMatchObject({ previous: null, complete: false });
  expect(result.reason).toContain('損毀');
  expect(JSON.parse(await readFile(file, 'utf8')).commit).toBe(result.commit);
});

it('without Git, reports that versions cannot be compared', async () => {
  const bare = await mkdtemp(path.join(os.tmpdir(), 'server-version-bare-'));
  const result = await observeServerVersion({
    repo: bare,
    file: path.join(bare, 'v.json'),
  });
  expect(result).toMatchObject({ commit: null, complete: false });
  expect(result.reason).toContain('沒有 Git');
  await rm(bare, { recursive: true, force: true });
});
