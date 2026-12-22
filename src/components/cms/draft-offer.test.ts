import { expect, test } from 'vitest';
import { compareDraft, describeChanges } from './draft-offer';

const snap = (revision: string, markdown: string, title = 'T') => ({
  revision,
  markdown,
  frontmatter: { id: 'p1', title },
});
const base = snap('r1', 'one\ntwo\nthree\nfour\nfive\n');

test('a draft identical to where it started has no edits, even if the server moved', () => {
  const result = compareDraft(
    base,
    { ...base },
    snap('r2', 'one\nTWO\nthree\nfour\nfive\n')
  );
  expect(result.noEdits).toBe(true);
  expect(result.theirs).toEqual({ added: 1, removed: 1, fields: [] });
});

test('edits on different lines merge onto the newer server version', () => {
  const local = snap('r1', 'one\ntwo\nthree\nfour\nFIVE\n', 'New title');
  const remote = snap('r2', 'ONE\ntwo\nthree\nfour\nfive\n');
  const result = compareDraft(base, local, remote);
  expect(result.noEdits).toBe(false);
  expect(result.yours).toEqual({ added: 1, removed: 1, fields: ['title'] });
  expect(result.theirs).toEqual({ added: 1, removed: 1, fields: [] });
  expect(result.merged).toEqual({
    revision: 'r2',
    markdown: 'ONE\ntwo\nthree\nfour\nFIVE\n',
    frontmatter: { id: 'p1', title: 'New title' },
  });
  expect(describeChanges(result.yours)).toBe('正文 +1／−1 行、欄位 title');
});

test('edits to the same line are not merged', () => {
  const result = compareDraft(
    base,
    snap('r1', 'one\nmine\nthree\nfour\nfive\n'),
    snap('r2', 'one\ntheirs\nthree\nfour\nfive\n')
  );
  expect(result.merged).toBeUndefined();
  expect(result.noEdits).toBe(false);
});

test('when the server has not moved there is nothing to merge', () => {
  const local = snap('r1', 'one\ntwo\nthree\nfour\nfive\nsix\n');
  const result = compareDraft(base, local, { ...base });
  expect(result.theirs).toBeUndefined();
  expect(result.merged).toBeUndefined();
  expect(result.yours).toEqual({ added: 1, removed: 0, fields: [] });
});

test('an old draft without a base is compared with the server and never dropped', () => {
  const result = compareDraft(
    undefined,
    snap('r1', 'one\n'),
    snap('r2', 'one\ntwo\n')
  );
  expect(result.base).toBeUndefined();
  expect(result.noEdits).toBe(false);
  expect(result.yours).toEqual({ added: 0, removed: 1, fields: [] });
  expect(describeChanges({ added: 0, removed: 0, fields: [] })).toBe(
    '沒有內容差異'
  );
});
