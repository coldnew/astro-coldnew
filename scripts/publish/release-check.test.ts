import { expect, test } from 'vitest';
import {
  commitLevel,
  nextVersion,
  recommendRelease,
  unreleasedItems,
} from './release-check.mjs';

const changelog = (items: string) =>
  `# Changelog\n\n## Unreleased\n\n### 修正\n${items}\n## v1.5.0 — 2026-12-24\n\n- old item\n`;
const c = (subject: string, body = '') => ({
  sha: 'abcdef1234',
  subject,
  body,
});

test('commit types map to release levels', () => {
  expect(commitLevel('docs(tasks): x')).toBe('none');
  expect(commitLevel('test(ai): x')).toBe('none');
  expect(commitLevel('fix(notes): x')).toBe('patch');
  expect(commitLevel('perf: x')).toBe('patch');
  expect(commitLevel('feat(diary): x')).toBe('minor');
  expect(commitLevel('feat!: x')).toBe('major');
  expect(commitLevel('fix: x', 'BREAKING CHANGE: y')).toBe('major');
  expect(commitLevel('Merge branch x')).toBe('none');
});

test('next version, with 0.x breaking changes bumping minor', () => {
  expect(nextVersion('v1.5.0', 'patch')).toBe('v1.5.1');
  expect(nextVersion('v1.5.3', 'minor')).toBe('v1.6.0');
  expect(nextVersion('v1.5.3', 'major')).toBe('v2.0.0');
  expect(nextVersion('v0.3.1', 'major')).toBe('v0.4.0');
});

test('only Unreleased items count, not released ones', () => {
  expect(unreleasedItems(changelog('- a\n- b\n'))).toHaveLength(2);
  expect(unreleasedItems(changelog(''))).toHaveLength(0);
});

test('mixed changes take the highest level and flag a missing changelog', () => {
  const docsOnly = recommendRelease({
    lastTag: 'v1.5.0',
    commits: [c('docs: a'), c('test: b')],
    changelog: changelog(''),
  });
  expect(docsOnly).toMatchObject({
    level: 'none',
    candidate: null,
    problems: [],
  });

  const mixed = recommendRelease({
    lastTag: 'v1.5.0',
    commits: [c('fix: a'), c('feat: b'), c('docs: c')],
    changelog: changelog('- a\n'),
  });
  expect(mixed).toMatchObject({
    level: 'minor',
    candidate: 'v1.6.0',
    problems: [],
  });
  expect(mixed.reasons).toHaveLength(2);

  const noNotes = recommendRelease({
    lastTag: 'v1.5.0',
    commits: [c('fix: a')],
    changelog: changelog(''),
  });
  expect(noNotes.problems[0]).toMatch(/Unreleased 沒有項目/);
});

test('nothing since the tag means no release', () => {
  expect(
    recommendRelease({
      lastTag: 'v1.5.0',
      commits: [],
      changelog: changelog(''),
    })
  ).toMatchObject({ level: 'none', candidate: null, commits: 0 });
});
