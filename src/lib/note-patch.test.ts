import { assert, describe, expect, it } from 'vitest';
import { applyNotePatch, createNotePatch, isNotePatch } from './note-patch';

const revision = 'a'.repeat(64);
const source = `${'中文🙂\r\n\r\n'.repeat(300)}End.\n`;
describe('exact incremental source patches', () => {
  it('sends a tiny exact insertion without repeating a large document', () => {
    const target = source.replace('End.', 'End. Local.');
    const patch = createNotePatch('page', revision, source, target);
    assert(patch);
    expect(isNotePatch(patch)).toBe(true);
    expect(patch.changes).toEqual([
      {
        from: source.indexOf('End.') + 4,
        to: source.indexOf('End.') + 4,
        oldText: '',
        insert: ' Local.',
      },
    ]);
    expect(JSON.stringify(patch).length).toBeLessThan(source.length / 10);
    expect(applyNotePatch(source, patch)).toBe(target);
  });
  it('preserves CRLF, emoji, final newline and disjoint edits byte for byte', () => {
    const target = source
      .replace('中文🙂', '中文🙃')
      .replace('End.\n', 'Changed.');
    const patch = createNotePatch('page', revision, source, target);
    assert(patch);
    expect(applyNotePatch(source, patch)).toBe(target);
  });
  it('falls back to full content for small or oversized replacements', () => {
    expect(createNotePatch('page', revision, 'a', 'b')).toBeUndefined();
    expect(
      createNotePatch('page', revision, source, 'Other.\n'.repeat(500))
    ).toBeUndefined();
  });
  it('rejects old-text mismatches, unsorted/overlapping ranges and out-of-bounds edits', () => {
    const patch = createNotePatch(
      'page',
      revision,
      source,
      source.replace('End.', 'Local.')
    );
    assert(patch);
    expect(() =>
      applyNotePatch(source.replace('End.', 'Other.'), patch)
    ).toThrow();
    const change = patch.changes[0];
    expect(() =>
      applyNotePatch(source, { ...patch, changes: [change, change] })
    ).toThrow();
    expect(() =>
      applyNotePatch(source, {
        ...patch,
        changes: [
          {
            from: source.length + 1,
            to: source.length + 1,
            oldText: '',
            insert: 'X',
          },
        ],
      })
    ).toThrow();
    for (const value of [
      null,
      {},
      { ...patch, version: 2 },
      { ...patch, baseRevision: 'old' },
      { ...patch, changes: [{ ...change, from: -1 }] },
      { ...patch, changes: [{ ...change, oldText: '' }] },
    ])
      expect(isNotePatch(value)).toBe(false);
  });
  it('bounds work for a very large document with a small edit', () => {
    const long = 'Same paragraph.\n\n'.repeat(10000);
    const patch = createNotePatch('page', revision, long, `${long}Appended.`);
    assert(patch);
    expect(patch.changes).toHaveLength(1);
    expect(applyNotePatch(long, patch)).toBe(`${long}Appended.`);
  });
});
