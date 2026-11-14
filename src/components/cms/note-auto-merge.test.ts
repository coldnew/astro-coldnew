import { history, redo, undo } from '@codemirror/commands';
import { EditorState, Transaction } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  autoMergeNote,
  mergeNoteText,
  noteTextChanges,
} from './note-auto-merge';
import type { NoteConflictSnapshot } from './note-conflicts';

const base: NoteConflictSnapshot = {
  revision: 'base',
  markdown: 'First.\n\nSecond.\n',
  frontmatter: {
    title: 'Note',
    id: 'id',
    workspaceId: 'blog',
    published: false,
    unknown: { keep: true },
  },
};
const local = (markdown = base.markdown, patch = {}) => ({
  ...structuredClone(base),
  markdown,
  frontmatter: { ...base.frontmatter, ...patch },
});
const remote = (markdown = base.markdown, patch = {}) => ({
  ...local(markdown, patch),
  revision: 'remote',
});
describe('multi-connection source rebase', () => {
  it('combines different lines and independent metadata, retaining unknown values', () => {
    expect(
      autoMergeNote(
        base,
        local('Local.\n\nSecond.\n', { title: 'Local title' }),
        remote('First.\n\nRemote.\n', { description: 'Remote description' })
      )
    ).toEqual({
      revision: 'remote',
      markdown: 'Local.\n\nRemote.\n',
      frontmatter: {
        ...base.frontmatter,
        title: 'Local title',
        description: 'Remote description',
      },
    });
  });
  it('preserves exact unknown MDX, unicode, CRLF and final newline changes', () => {
    const source =
      'import X from "x";\r\n\r\n<Unknown prop={{ keep: true }} />\r\n\r\n中文🙂\r\n';
    expect(
      mergeNoteText(
        source,
        source.replace('中文🙂', '本機🙂'),
        source.replace('from "x"', 'from "remote"')
      )
    ).toBe(
      source.replace('中文🙂', '本機🙂').replace('from "x"', 'from "remote"')
    );
    expect(mergeNoteText('a\nb\n', 'A\nb\n', 'a\nb')).toBe('A\nb');
  });
  it('deduplicates identical edits and accepts unilateral changes', () => {
    expect(mergeNoteText('a\nb\nc', 'A\nb\nc', 'A\nb\nC')).toBe('A\nb\nC');
    expect(mergeNoteText('', 'new', '')).toBe('new');
  });
  it('refuses overlapping replacements, competing insertions and insertion/deletion boundaries', () => {
    expect(mergeNoteText('first\n', 'local\n', 'remote\n')).toBeUndefined();
    expect(
      mergeNoteText('a\nb\n', 'a\nlocal\nb\n', 'a\nremote\nb\n')
    ).toBeUndefined();
    expect(mergeNoteText('a\nb\n', 'b\n', 'a\ninsert\nb\n')).toBeUndefined();
  });
  it('handles deletion and additions at separate locations', () => {
    expect(mergeNoteText('a\nb\nc\nd\n', 'a\nc\nd\n', 'a\nb\nc\nd\ne\n')).toBe(
      'a\nc\nd\ne\n'
    );
  });
  it('distinguishes removed, null and empty metadata without mutating inputs', () => {
    const a = local();
    delete (a.frontmatter as Record<string, unknown>).unknown;
    const b = remote(undefined, { empty: '', nullable: null });
    const before = structuredClone({ base, a, b });
    expect(autoMergeNote(base, a, b)?.frontmatter).toEqual({
      title: 'Note',
      id: 'id',
      workspaceId: 'blog',
      published: false,
      empty: '',
      nullable: null,
    });
    expect({ base, a, b }).toEqual(before);
  });
  it('refuses missing/stale bases, conflicting properties and protected transitions', () => {
    expect(autoMergeNote(undefined, local(), remote())).toBeUndefined();
    expect(
      autoMergeNote({ ...base, revision: 'stale' }, local(), remote())
    ).toBeUndefined();
    expect(
      autoMergeNote(
        base,
        local(undefined, { title: 'A' }),
        remote(undefined, { title: 'B' })
      )
    ).toBeUndefined();
    for (const patch of [
      { id: 'other' },
      { workspaceId: 'other' },
      { published: true },
      { deletedAt: 'now' },
      { alias: ['/new'] },
    ])
      expect(
        autoMergeNote(base, local(), remote(undefined, patch))
      ).toBeUndefined();
  });
  it('bounds work for oversized concurrent changes', () => {
    const large = 'line\n'.repeat(1100);
    expect(
      mergeNoteText(large, `local\n${large}`, `${large}remote`)
    ).toBeUndefined();
  });
});

it('maps editor history through exact disjoint remote ranges', () => {
  const before = 'Local.\n\nRemote.\n';
  expect(noteTextChanges(before, 'Local.\n\nChanged remote.\n')).toEqual([
    { from: 8, to: 16, insert: 'Changed remote.\n' },
  ]);
});

it('source undo and redo preserve remote changes on another line', () => {
  let state = EditorState.create({
    doc: 'First.\n\nSecond.\n',
    extensions: [history()],
  });
  state = state.update({ changes: { from: 6, insert: ' Local.' } }).state;
  const merged = state.doc.toString().replace('Second.', 'Remote.');
  state = state.update({
    changes: noteTextChanges(state.doc.toString(), merged),
    annotations: Transaction.addToHistory.of(false),
  }).state;
  const target = {
    get state() {
      return state;
    },
    dispatch: (transaction: Transaction) => {
      state = transaction.state;
    },
  };
  expect(undo(target)).toBe(true);
  expect(state.doc.toString()).toBe('First.\n\nRemote.\n');
  expect(redo(target)).toBe(true);
  expect(state.doc.toString()).toBe('First. Local.\n\nRemote.\n');
});
