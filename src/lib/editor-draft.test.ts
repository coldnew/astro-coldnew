import { describe, expect, it } from 'vitest';
import {
  EDITOR_DRAFT_LIMIT,
  parseEditorDraft,
  selectionAnchor,
  textFingerprint,
} from './editor-draft.mjs';

describe('editor draft', () => {
  it('fingerprints text stably and distinguishes edits', () => {
    expect(textFingerprint('hello')).toBe(textFingerprint('hello'));
    expect(textFingerprint('hello')).not.toBe(textFingerprint('hellp'));
    expect(textFingerprint('中文內容')).not.toBe(textFingerprint('中文內客'));
  });

  it('accepts a draft only for the active page', () => {
    const value = { pageId: 'a', revision: 'r1', markdown: 'body' };
    expect(parseEditorDraft(value, 'a')).toEqual({
      pageId: 'a',
      revision: 'r1',
      markdown: 'body',
      fingerprint: textFingerprint('body'),
    });
    expect(parseEditorDraft(value, 'b')).toBeNull();
    expect(parseEditorDraft(value, '')).toBeNull();
    expect(parseEditorDraft({ ...value, revision: '' }, 'a')).toBeNull();
    expect(parseEditorDraft({ ...value, markdown: 1 }, 'a')).toBeNull();
    expect(
      parseEditorDraft(
        { ...value, markdown: 'x'.repeat(EDITOR_DRAFT_LIMIT + 1) },
        'a'
      )
    ).toBeNull();
  });

  it('keeps only an in-range selection', () => {
    const base = { pageId: 'a', revision: 'r', markdown: 'abcdef' };
    expect(
      parseEditorDraft({ ...base, selection: { start: 1, end: 3 } }, 'a')
        ?.selection
    ).toEqual({ start: 1, end: 3 });
    for (const selection of [
      { start: 3, end: 3 },
      { start: -1, end: 2 },
      { start: 0, end: 7 },
      { start: 0.5, end: 2 },
    ])
      expect(
        parseEditorDraft({ ...base, selection }, 'a')?.selection
      ).toBeUndefined();
  });

  it('anchors a selection that appears exactly once', () => {
    expect(selectionAnchor('one two three', 'two')).toEqual({
      start: 4,
      end: 7,
    });
    expect(selectionAnchor('two two', 'two')).toBeUndefined();
    expect(selectionAnchor('one', 'four')).toBeUndefined();
    expect(selectionAnchor('one', '')).toBeUndefined();
  });
});
