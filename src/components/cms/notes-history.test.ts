import { describe, expect, it } from 'vitest';
import {
  notesState,
  notesUrl,
  parseOpened,
  readNotesEntry,
  rememberOpened,
  sameNotesEntry,
} from './notes-history';

describe('notes history', () => {
  it('builds the existing app URL shape', () => {
    expect(notesUrl({ workspaceId: 'blog', path: 'a b/筆記.mdx' })).toBe(
      `/notes?workspace=blog&path=${encodeURIComponent('a b/筆記.mdx')}`
    );
    expect(notesUrl({ workspaceId: 'personal', path: '' })).toBe(
      '/notes?workspace=personal'
    );
  });

  it('restores saved view only for the matching entry', () => {
    const state = notesState(
      { workspaceId: 'blog', path: 'a.mdx' },
      { mode: 'markdown', scrollY: 420.4 }
    );
    expect(
      readNotesEntry('?workspace=blog&path=a.mdx', state, 'personal')
    ).toEqual({
      notes: 1,
      workspaceId: 'blog',
      path: 'a.mdx',
      mode: 'markdown',
      scrollY: 420,
    });
    expect(
      readNotesEntry('?workspace=blog&path=b.mdx', state, 'personal')
    ).toEqual({ notes: 1, workspaceId: 'blog', path: 'b.mdx' });
  });

  it('accepts old bookmarks and foreign history state', () => {
    expect(readNotesEntry('?path=a.mdx', { other: true }, 'personal')).toEqual({
      notes: 1,
      workspaceId: 'personal',
      path: 'a.mdx',
    });
    expect(
      readNotesEntry(
        '?path=a.mdx',
        { notes: 1, workspaceId: 'blog', path: 'a.mdx', scrollY: 'x' },
        'personal'
      )
    ).toEqual({ notes: 1, workspaceId: 'blog', path: 'a.mdx' });
    expect(readNotesEntry('', null, 'personal').path).toBe('');
    expect(
      sameNotesEntry(
        { workspaceId: 'a', path: 'x' },
        { workspaceId: 'a', path: 'x' }
      )
    ).toBe(true);
  });

  it('keeps recovery draft identity separate from home and source paths', () => {
    const entry = { workspaceId: 'personal', path: '', draft: 'id|session' };
    expect(notesUrl(entry)).toBe(
      '/notes?workspace=personal&draft=id%7Csession'
    );
    expect(
      readNotesEntry(
        '?workspace=personal&draft=id%7Csession',
        notesState(entry),
        'blog'
      )
    ).toEqual({ notes: 1, ...entry });
    expect(sameNotesEntry(entry, { workspaceId: 'personal', path: '' })).toBe(
      false
    );
    expect(sameNotesEntry(entry, { ...entry, draft: 'another' })).toBe(false);
    expect(
      readNotesEntry(
        '?workspace=personal&draft=another',
        notesState(entry, { mode: 'markdown', scrollY: 90 }),
        'blog'
      )
    ).toEqual({ notes: 1, ...entry, draft: 'another' });
    const unbased = { ...entry, path: 'old.mdx' };
    expect(readNotesEntry(notesUrl(unbased).slice(6), null, 'blog')).toEqual({
      notes: 1,
      ...unbased,
    });
  });

  it('keeps a bounded recently opened list per workspace', () => {
    let opened = {};
    for (const id of ['1', '2', '3', '2', '4', '5', '6', '7', '8', '9'])
      opened = rememberOpened(opened, 'w', id);
    expect(opened).toEqual({ w: ['9', '8', '7', '6', '5', '4', '2', '3'] });
    expect(parseOpened(JSON.stringify(opened))).toEqual(opened);
    expect(parseOpened('{bad')).toEqual({});
    expect(parseOpened('[1]')).toEqual({});
    expect(parseOpened('{"w":[1,"a"],"x":"no"}')).toEqual({ w: ['a'] });
  });
});

describe('full-page views', () => {
  it('round-trips a view in the URL and distinguishes entries', () => {
    expect(notesUrl({ workspaceId: 'w', path: '', view: 'library' })).toBe(
      '/notes?workspace=w&view=library'
    );
    expect(readNotesEntry('?workspace=w&view=library', null, 'p')).toEqual({
      notes: 1,
      workspaceId: 'w',
      path: '',
      view: 'library',
    });
    expect(
      sameNotesEntry(
        { workspaceId: 'w', path: '' },
        { workspaceId: 'w', path: '', view: 'library' }
      )
    ).toBe(false);
  });
  it('keeps the open chat in the URL', () => {
    const entry = { workspaceId: 'w', path: '', view: 'chat', chat: 'c1' };
    expect(notesUrl(entry)).toBe('/notes?workspace=w&view=chat&chat=c1');
    expect(readNotesEntry('?workspace=w&view=chat&chat=c1', null, 'p')).toEqual(
      { notes: 1, ...entry }
    );
    expect(sameNotesEntry(entry, { ...entry, chat: 'c2' })).toBe(false);
    expect(readNotesEntry('?workspace=w&chat=c1', null, 'p').chat).toBe(
      undefined
    );
  });
});
