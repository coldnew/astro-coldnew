import { describe, expect, it } from 'vitest';
import { draftInventory, sameDraftSnapshot } from './draft-inventory';
import type { NoteDraft } from './note-drafts';

const draft: NoteDraft = {
  key: 'id|session',
  page: 'id',
  session: 'session',
  workspaceId: 'personal',
  path: 'personal/original.mdx',
  baseRevision: 'r1',
  markdown: '<Unknown />',
  form: { title: 'Local' },
  updatedAt: '2026-11-09',
};
const page = {
  id: 'id',
  path: draft.path,
  workspaceId: 'personal',
  revision: 'r1',
};
describe('local draft source inventory', () => {
  it('follows identity across paths and workspaces without claiming a same-name replacement', () => {
    expect(
      draftInventory(
        [draft],
        [{ ...page, path: 'personal/renamed.mdx' }],
        'personal'
      )[0].state
    ).toBe('renamed');
    expect(
      draftInventory(
        [draft],
        [{ ...page, workspaceId: 'blog', path: 'blog/a.mdx' }],
        'personal'
      )[0].state
    ).toBe('moved');
    const replaced = draftInventory(
      [draft],
      [{ ...page, id: 'other' }],
      'personal'
    )[0];
    expect(replaced.state).toBe('missing');
    expect(replaced.replacedPath).toBe(true);
    expect(replaced.source).toBeUndefined();
  });
  it('separates missing, duplicate, trash, stale and unknown baselines', () => {
    expect(draftInventory([draft], [], '*')[0].state).toBe('missing');
    expect(
      draftInventory(
        [draft],
        [page, { ...page, path: 'personal/b.mdx' }],
        '*'
      )[0].state
    ).toBe('ambiguous');
    expect(
      draftInventory([draft], [{ ...page, deletedAt: 'now' }], '*')[0].state
    ).toBe('trash');
    expect(
      draftInventory([draft], [{ ...page, revision: 'r2' }], '*')[0].state
    ).toBe('changed');
    expect(
      draftInventory([{ ...draft, baseRevision: undefined }], [page], '*')[0]
        .state
    ).toBe('unbased');
    expect(draftInventory([draft], [page], '*')[0].state).toBe('current');
  });
  it('keeps every session/retained proposal and scopes by the saved workspace', () => {
    const retained = {
      ...draft,
      key: 'id|retained',
      session: 'retained',
      retained: true,
      mergeDraft: { version: 99 },
      updatedAt: '2026-11-10',
    };
    const items = draftInventory(
      [draft, retained, { ...draft, workspaceId: 'blog' }],
      [],
      'personal'
    );
    expect(items.map((item) => item.draft.key)).toEqual([
      'id|retained',
      draft.key,
    ]);
    expect(items[0].draft.mergeDraft).toEqual({ version: 99 });
    expect(
      draftInventory(
        [draft, { ...draft, page: 'new:n', path: '', baseRevision: undefined }],
        [],
        '*'
      )[1].state
    ).toBe('new');
  });
  it('requires the full reviewed record, including opaque operation data', () => {
    expect(sameDraftSnapshot(draft, structuredClone(draft))).toBe(true);
    expect(
      sameDraftSnapshot(draft, { ...draft, pendingSave: { version: 99 } })
    ).toBe(false);
    expect(sameDraftSnapshot(draft, { ...draft, markdown: 'newer' })).toBe(
      false
    );
  });
});
