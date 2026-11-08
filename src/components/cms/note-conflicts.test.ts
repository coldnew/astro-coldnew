import { describe, expect, it } from 'vitest';
import {
  compareNoteConflict,
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
  projectConflictFrontmatter,
} from './note-conflicts';

const snapshot = (
  markdown: string,
  frontmatter: Record<string, unknown> = {}
): NoteConflictSnapshot => ({ revision: 'revision', markdown, frontmatter });

describe('note conflict comparison', () => {
  it('projects only explicit changes, retaining untouched unknown metadata', () => {
    const source = {
      custom: { keep: '中文' },
      nullable: null,
      tags: ['old'],
      title: 'old',
    };
    expect(
      projectConflictFrontmatter(source, { title: 'new', tags: null })
    ).toEqual({ custom: { keep: '中文' }, nullable: null, title: 'new' });
    expect(source.tags).toEqual(['old']);
    expect(
      projectConflictFrontmatter(
        source,
        { customNull: null, customEmpty: '' },
        ['customNull', 'customEmpty']
      )
    ).toMatchObject({ customNull: null, customEmpty: '' });
  });
  it('distinguishes independent and competing raw source edits', () => {
    const base = snapshot('<Unknown value={1} />\n中文🙂');
    expect(compareNoteConflict(base, base, base).markdown).toBe('unchanged');
    expect(compareNoteConflict(base, snapshot('local'), base).markdown).toBe(
      'local'
    );
    expect(compareNoteConflict(base, base, snapshot('remote')).markdown).toBe(
      'remote'
    );
    expect(
      compareNoteConflict(base, snapshot('same'), snapshot('same')).markdown
    ).toBe('same-change');
    expect(
      compareNoteConflict(base, snapshot('local'), snapshot('remote')).markdown
    ).toBe('conflict');
    expect(base.markdown).toBe('<Unknown value={1} />\n中文🙂');
  });

  it('compares unknown metadata structurally, keeping array order and missing fields', () => {
    const base = snapshot('body', {
      custom: { a: 1, b: 2 },
      tags: ['a', 'b'],
      removed: null,
    });
    const local = snapshot('body', {
      custom: { b: 2, a: 1 },
      tags: ['b', 'a'],
    });
    const remote = snapshot('body', {
      custom: { a: 3, b: 2 },
      tags: ['a', 'b'],
      removed: null,
      added: 'new',
    });
    const result = compareNoteConflict(base, local, remote);
    expect(
      Object.fromEntries(result.fields.map((item) => [item.key, item.change]))
    ).toEqual({
      added: 'remote',
      custom: 'remote',
      removed: 'local',
      tags: 'local',
    });
    const removed = result.fields.find((item) => item.key === 'removed');
    expect(removed?.local).toEqual({ present: false });
    expect(removed?.remote).toEqual({ present: true, value: null });
  });

  it('does not invent a baseline for legacy drafts', () => {
    const result = compareNoteConflict(
      undefined,
      snapshot('local', { title: 'local' }),
      snapshot('remote', { title: 'remote' })
    );
    expect(result.hasBase).toBe(false);
    expect(result.markdown).toBe('unknown-base');
    expect(result.fields[0]).toMatchObject({
      change: 'unknown-base',
      base: undefined,
    });
    expect(
      compareNoteConflict(undefined, snapshot('same'), snapshot('same'))
        .markdown
    ).toBe('unchanged');
  });

  it('rejects unsupported or incomplete snapshot shapes', () => {
    expect(isNoteConflictSnapshot(snapshot('body'))).toBe(true);
    for (const value of [
      null,
      [],
      {},
      { ...snapshot(''), revision: '' },
      { ...snapshot(''), frontmatter: [] },
    ])
      expect(isNoteConflictSnapshot(value)).toBe(false);
  });
});
