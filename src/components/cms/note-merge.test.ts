import { describe, expect, it } from 'vitest';
import type { NoteConflictSnapshot } from './note-conflicts';
import { compileNoteMerge, isNoteMergeDraft } from './note-merge';

const remote: NoteConflictSnapshot = {
  revision: 'reviewed-revision',
  markdown: '<Unknown keep={true} />\n中文🙂\n',
  frontmatter: {
    title: 'Note',
    id: 'page',
    workspaceId: 'personal',
    published: false,
    alias: ['/stable/'],
    custom: { keep: ['一', 'two'] },
    empty: null,
    remove: 'old',
  },
};
const target = (patch: Record<string, unknown> = {}) =>
  JSON.stringify({ ...remote.frontmatter, ...patch });

describe('explicit note merge compilation', () => {
  it('only resumes supported proposal snapshots, retaining unknown formats for manual handling', () => {
    const proposal = {
      version: 1,
      editId: 'edit',
      pageId: 'page',
      sourceRevision: 'source',
      sourceMarkdown: 'local',
      sourceForm: { title: 'Note' },
      reviewed: remote,
      markdown: 'merged',
      metadataText: target(),
    };
    expect(isNoteMergeDraft(proposal)).toBe(true);
    for (const value of [
      { ...proposal, version: 9 },
      { ...proposal, reviewed: {} },
      { ...proposal, sourceForm: [] },
      { ...proposal, editId: '' },
    ])
      expect(isNoteMergeDraft(value)).toBe(false);
  });
  it('keeps raw MDX and unchanged unknown metadata without serializing the source again', () => {
    const before = structuredClone(remote);
    const body = `export const value = { one: 1 };\n\n${remote.markdown}\nLocal and remote combined.\n`;
    const result = compileNoteMerge(remote, body, target(), remote.revision);
    expect(result.markdown).toBe(body);
    expect(result.frontmatter).toEqual({});
    expect(result.preserveEmptyFields).toEqual(['empty']);
    expect(remote).toEqual(before);
  });
  it('distinguishes removed keys, retained null and empty strings, and user-combined values', () => {
    const next = {
      ...remote.frontmatter,
      custom: { keep: ['一', 'two', 'combined'] },
      empty: '',
      addedNull: null,
    };
    delete (next as Record<string, unknown>).remove;
    const result = compileNoteMerge(
      remote,
      remote.markdown,
      JSON.stringify(next),
      remote.revision
    );
    expect(result.frontmatter).toEqual({
      custom: next.custom,
      empty: '',
      addedNull: null,
      remove: null,
    });
    expect(result.preserveEmptyFields).toEqual(['empty', 'addedNull']);
    expect(result.removedFields).toEqual(['remove']);
  });
  it('refuses to merge against a newer unreviewed revision', () => {
    expect(() =>
      compileNoteMerge(remote, 'body', target(), 'newer-revision')
    ).toThrow('重新比較');
  });
  it('keeps note identity, workspace, trash state and public aliases outside content merging', () => {
    for (const patch of [
      { id: 'other' },
      { workspaceId: 'blog' },
      { published: true },
      { deletedAt: 'now' },
      { alias: ['/changed/'] },
    ])
      expect(() =>
        compileNoteMerge(remote, 'body', target(patch), remote.revision)
      ).toThrow('專用操作');
  });
  it('allows an explicitly untitled merge without preserving an empty title field', () => {
    for (const title of ['', '   ', null]) {
      const result = compileNoteMerge(
        remote,
        'merged body',
        target({ title }),
        remote.revision
      );
      expect(result.frontmatter.title).toBeNull();
      expect(result.preserveEmptyFields).not.toContain('title');
      expect(result.removedFields).toContain('title');
    }
  });
  it('rejects malformed targets before any save request can be assembled', () => {
    for (const text of [
      '{bad',
      '[]',
      'null',
      target({ title: 123 }),
      target({ title: [] }),
    ])
      expect(() =>
        compileNoteMerge(remote, 'body', text, remote.revision)
      ).toThrow();
  });
  it('treats unusual unknown keys as data rather than prototype assignments', () => {
    const metadata = target({
      ...JSON.parse('{"__proto__":{"polluted":true}}'),
    });
    const result = compileNoteMerge(
      remote,
      remote.markdown,
      metadata,
      remote.revision
    );
    expect(Object.hasOwn(result.frontmatter, '__proto__')).toBe(true);
    expect(result.frontmatter.__proto__).toEqual({ polluted: true });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
