import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertDate,
  assertFinalNotes,
  prepareChangelog,
  releaseSection,
} from '../lib/release-changelog.mjs';
import {
  git,
  parseVersion,
  resolveBuildVersion,
} from '../lib/release-version.mjs';
import { main, prepareRelease } from './release-prepare.mjs';

const roots: string[] = [];
const notes = '### 新增\n\n- 可靠的本機草稿與筆記。\n';
const changelog =
  '# 更新紀錄\n\n## Unreleased\n\n- 新功能\n\n## v0.1.0 — 發版基準草稿，尚未建立 tag\n\n- 基準草稿\n';
function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'release-prepare-'));
  roots.push(root);
  writeFileSync(
    path.join(root, 'package.json'),
    `${JSON.stringify(
      { name: 'fixture', version: '0.0.1', scripts: { keep: 'unchanged' } },
      null,
      2
    )}\n`
  );
  writeFileSync(
    path.join(root, 'package-lock.json'),
    `${JSON.stringify(
      {
        version: '0.0.1',
        lockfileVersion: 3,
        packages: {
          '': { version: '0.0.1' },
          'node_modules/example': { version: '9.8.7' },
        },
      },
      null,
      2
    )}\n`
  );
  writeFileSync(path.join(root, 'CHANGELOG.md'), changelog);
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'user.name', 'Release Test');
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'test: baseline');
  return root;
}
const options = (root: string) => ({
  version: '0.1.0',
  source: git(root, 'rev-parse', 'HEAD'),
  date: '2026-11-16',
  notes,
});
function commit(root: string) {
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'chore(release): v0.1.0');
}
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe('release preparation', () => {
  it('previews without writing and applies only three files with dependency versions intact', () => {
    const root = fixture();
    const input = options(root);
    const preview = prepareRelease(root, input);
    expect(preview.written).toBe(false);
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(preview.changes.map((item: { file: string }) => item.file)).toEqual([
      'package.json',
      'package-lock.json',
      'CHANGELOG.md',
    ]);
    prepareRelease(root, { ...input, write: true });
    const pkg = JSON.parse(
      readFileSync(path.join(root, 'package.json'), 'utf8')
    );
    const lock = JSON.parse(
      readFileSync(path.join(root, 'package-lock.json'), 'utf8')
    );
    expect(pkg.version).toBe('0.1.0');
    expect(pkg.scripts.keep).toBe('unchanged');
    expect(lock.version).toBe('0.1.0');
    expect(lock.packages[''].version).toBe('0.1.0');
    expect(lock.packages['node_modules/example'].version).toBe('9.8.7');
    expect(
      releaseSection(
        readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
        '0.1.0'
      )
    ).toEqual({ date: input.date, notes: notes.trim() });
    expect(git(root, 'tag', '--list')).toBe('');
    expect(() => prepareRelease(root, input)).toThrow(/clean/);
  });
  it.each([
    'v0.1.0',
    '01.2.3',
    '1.2',
    '1.2.3-beta.1',
    '1.2.3+meta',
    '9007199254740992.0.0',
  ])('rejects non-exact version %s', (version) =>
    expect(() => parseVersion(version)).toThrow());
  it('rejects dirty tracked and untracked source, stale and abbreviated SHA without writes', () => {
    const root = fixture();
    const input = options(root);
    expect(() =>
      prepareRelease(root, { ...input, source: 'a'.repeat(40) })
    ).toThrow(/stale/);
    expect(() =>
      prepareRelease(root, { ...input, source: input.source.slice(0, 12) })
    ).toThrow(/SHA/);
    writeFileSync(path.join(root, 'untracked'), 'private');
    expect(() => prepareRelease(root, input)).toThrow(/clean/);
    rmSync(path.join(root, 'untracked'));
    writeFileSync(path.join(root, 'CHANGELOG.md'), `${changelog}\nchanged`);
    expect(() => prepareRelease(root, input)).toThrow(/clean/);
    expect(
      JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
    ).toBe('0.0.1');
  });
  it('rejects mismatched package/lock and duplicate tags', () => {
    const root = fixture();
    const file = path.join(root, 'package-lock.json');
    const lock = JSON.parse(readFileSync(file, 'utf8'));
    lock.packages[''].version = '0.0.2';
    writeFileSync(file, JSON.stringify(lock));
    commit(root);
    expect(() => prepareRelease(root, options(root))).toThrow(/must match/);
    lock.packages[''].version = '0.0.1';
    writeFileSync(file, JSON.stringify(lock));
    commit(root);
    git(root, 'tag', 'v0.1.0');
    expect(() => prepareRelease(root, options(root))).toThrow(/already exists/);
  });
  it('enforces initial baseline, increasing versions and serialized preparation', () => {
    const root = fixture();
    expect(() =>
      prepareRelease(root, { ...options(root), version: '0.2.0' })
    ).toThrow(/first baseline/);
    const lock = path.join(
      root,
      git(root, 'rev-parse', '--git-path', 'release-prepare.lock')
    );
    writeFileSync(lock, 'busy');
    expect(() =>
      prepareRelease(root, { ...options(root), write: true })
    ).toThrow();
    expect(git(root, 'status', '--porcelain')).toBe('');
    rmSync(lock);
    git(root, 'tag', '-a', 'v0.2.0', '-m', 'existing');
    expect(() => prepareRelease(root, options(root))).toThrow(/newer/);
  });
  it('preserves prior changelog versions and refuses missing, duplicate or unfinished sections', () => {
    const existing =
      '# Changes\n\n## Unreleased\n\n- Next\n\n## v0.1.0 — 2026-11-15\n\n- Existing\n';
    const result = prepareChangelog(existing, '0.2.0', '2026-11-16', notes);
    expect(releaseSection(result, '0.1.0').notes).toBe('- Existing');
    expect(() =>
      prepareChangelog(existing, '0.1.0', '2026-11-16', notes)
    ).toThrow(/already exists/);
    expect(() =>
      prepareChangelog('## Other\n', '0.1.0', '2026-11-16', notes)
    ).toThrow(/Unreleased/);
    expect(() => releaseSection(changelog, '0.1.0')).toThrow();
    expect(() =>
      releaseSection(
        `${existing}\n## v0.1.0 — 2026-11-16\n\n- Duplicate\n`,
        '0.1.0'
      )
    ).toThrow(/exactly one/);
    expect(() => releaseSection(existing, '0.2.0')).toThrow(/exactly one/);
    for (const value of [
      '',
      'TODO',
      '- TBD',
      '- 草稿',
      '- [ ] incomplete',
      '## v0.1.0\n- text',
    ])
      expect(() => assertFinalNotes(value)).toThrow();
    for (const date of ['2026-02-30', '2026-13-01', 'yesterday'])
      expect(() => assertDate(date)).toThrow();
  });
  it('rolls back an earlier write on a later file failure and preserves preexisting temporary files', () => {
    const root = fixture();
    const input = options(root);
    const filename = path.join(
      root,
      `package-lock.json.release-${process.pid}`
    );
    writeFileSync(path.join(root, '.git/info/exclude'), '*.release-*\n');
    writeFileSync(filename, 'owned by another operation');
    expect(() => prepareRelease(root, { ...input, write: true })).toThrow();
    expect(readFileSync(filename, 'utf8')).toBe('owned by another operation');
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toBe(
      changelog
    );
    expect(
      JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
    ).toBe('0.0.1');
  });
  it('runs the CLI preview, write and exact-tag verification without commits or tags', () => {
    const root = fixture();
    const notesFile = path.join(
      os.tmpdir(),
      `release-notes-${path.basename(root)}.md`
    );
    roots.push(notesFile);
    writeFileSync(notesFile, notes);
    const script = fileURLToPath(
      new URL('./release-prepare.mjs', import.meta.url)
    );
    const run = (args: string[]) =>
      spawnSync('rtk', ['proxy', process.execPath, script, ...args], {
        cwd: root,
        encoding: 'utf8',
      });
    const args = [
      '0.1.0',
      '--source',
      options(root).source,
      '--date',
      '2026-11-16',
      '--notes',
      notesFile,
    ];
    const preview = run(args);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain('diff --git');
    expect(preview.stdout).toContain('"written": false');
    expect(git(root, 'status', '--porcelain')).toBe('');
    const applied = run([...args, '--write']);
    expect(applied.status, applied.stderr).toBe(0);
    expect(git(root, 'tag', '--list')).toBe('');
    expect(git(root, 'rev-parse', 'HEAD')).toBe(options(root).source);
    commit(root);
    expect(run(['--check-tag', 'v0.1.0']).status).toBe(1);
    git(root, 'tag', '-a', 'v0.1.0', '-m', 'Release');
    expect(run(['--check-tag', 'v0.1.0']).status).toBe(0);
    expect(run(args).status).toBe(1);
  });
  it('rejects unknown CLI arguments', () => {
    expect(() => main(['0.1.0', '--push'], fixture())).toThrow(/Unknown/);
  });
});

describe('shared build version resolution', () => {
  it('distinguishes development, lightweight, exact annotated, dirty, later commits and missing Git', () => {
    const root = fixture();
    prepareRelease(root, { ...options(root), write: true });
    commit(root);
    expect(resolveBuildVersion(root).channel).toBe('development');
    git(root, 'tag', 'v0.1.0');
    expect(resolveBuildVersion(root).tag).toBeNull();
    expect(() => resolveBuildVersion(root, { releaseTag: 'v0.1.0' })).toThrow(
      /annotated/
    );
    git(root, 'tag', '-d', 'v0.1.0');
    git(root, 'tag', '-a', 'v0.1.0', '-m', 'Release v0.1.0');
    expect(
      resolveBuildVersion(root, {
        releaseTag: 'v0.1.0',
        builtAt: 'fixed',
        deployId: 'job-1',
      })
    ).toMatchObject({
      version: '0.1.0',
      tag: 'v0.1.0',
      channel: 'release',
      dirty: false,
      builtAt: 'fixed',
      deployId: 'job-1',
    });
    expect(() => resolveBuildVersion(root, { releaseTag: 'v0.2.0' })).toThrow();
    writeFileSync(path.join(root, 'new'), 'dirty');
    expect(resolveBuildVersion(root).version).toMatch(/\.dirty$/);
    expect(() => resolveBuildVersion(root, { releaseTag: 'v0.1.0' })).toThrow();
    commit(root);
    expect(resolveBuildVersion(root)).toMatchObject({
      tag: null,
      channel: 'development',
      dirty: false,
    });
    rmSync(path.join(root, '.git'), { recursive: true });
    expect(resolveBuildVersion(root)).toMatchObject({
      version: '0.1.0-dev.unknown',
      commit: null,
      dirty: null,
      channel: 'development',
    });
    expect(() => resolveBuildVersion(root, { releaseTag: 'v0.1.0' })).toThrow(
      /metadata/
    );
  });
});
