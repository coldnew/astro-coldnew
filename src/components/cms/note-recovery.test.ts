import { describe, expect, it } from 'vitest';
import { decideDraft, type NoteDraft, obsoleteDrafts } from './note-drafts';
import {
  hasUnconfirmedRecoveryCopy,
  isNoteRecoveryCopy,
  privateRecoveryFrontmatter,
  recoveryMetadataMatches,
} from './note-recovery';

const pending = {
  version: 2,
  requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  page: 'new:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  form: { workspaceId: 'personal', title: 'Copy', published: false },
  input: {
    markdown: 'local',
    frontmatter: { workspaceId: 'personal', title: 'Copy', published: false },
  },
};
describe('private recovery copies', () => {
  it('does not confirm a copy that silently dropped nullable or empty metadata', () => {
    const expected = { custom: { a: 1, b: 2 }, nullable: null, empty: '' };
    expect(
      recoveryMetadataMatches(expected, {
        id: 'copy',
        ...expected,
        custom: { b: 2, a: 1 },
      })
    ).toBe(true);
    expect(recoveryMetadataMatches(expected, { custom: expected.custom })).toBe(
      false
    );
  });
  it('removes original identity, public alias and hierarchy without discarding custom fields', () => {
    const source = {
      id: 'original',
      published: true,
      alias: ['/old/'],
      parentId: 'parent',
      position: '12',
      deletedAt: 'date',
      template: true,
      custom: { keep: ['中文'] },
      annotations: [{ unknown: true }],
    };
    const result = privateRecoveryFrontmatter(source, 'Recovered', 'personal');
    expect(result).toEqual({
      title: 'Recovered',
      workspaceId: 'personal',
      published: false,
      custom: source.custom,
      annotations: source.annotations,
    });
    expect(source.id).toBe('original');
  });
  it('retains unknown/unconfirmed receipts and validates completed copy identity', () => {
    expect(isNoteRecoveryCopy({ version: 1, pending })).toBe(true);
    expect(hasUnconfirmedRecoveryCopy({ version: 1, pending })).toBe(true);
    expect(hasUnconfirmedRecoveryCopy({ version: 7, opaque: true })).toBe(true);
    expect(isNoteRecoveryCopy({ version: 1, pending, confirmed: {} })).toBe(
      false
    );
    expect(
      hasUnconfirmedRecoveryCopy({
        version: 1,
        pending,
        confirmed: {
          id: 'copy',
          path: 'personal/copy.mdx',
          revision: 'a'.repeat(64),
          title: 'Copy',
        },
      })
    ).toBe(false);
    expect(
      isNoteRecoveryCopy({
        version: 1,
        pending: { ...pending, documentId: 'existing' },
      })
    ).toBe(false);
    expect(
      isNoteRecoveryCopy({
        version: 1,
        pending: { ...pending, input: { ...pending.input, revision: 'old' } },
      })
    ).toBe(false);
  });
  it('offers an unknown pending copy for explicit review even when the original text equals disk', () => {
    const page = {
      id: 'original',
      revision: 'r2',
      markdown: 'same',
      form: { title: 'A' },
    };
    const draft: NoteDraft = {
      key: 'original|session',
      page: page.id,
      session: 'session',
      workspaceId: 'personal',
      path: 'personal/a.mdx',
      baseRevision: 'r1',
      markdown: page.markdown,
      form: page.form,
      updatedAt: 'now',
      recoveryCopy: { version: 7, opaque: true },
    };
    expect(obsoleteDrafts([draft], page)).toEqual([]);
    expect(decideDraft([draft], page, 'session').action).toBe('offer');
  });
});
