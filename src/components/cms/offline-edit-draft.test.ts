import { expect, test } from 'vitest';
import { planDraftResume } from './note-draft-resume';
import { decideDraft, draftKey } from './note-drafts';
import {
  createOfflineEditDraft,
  isOfflineEditDraft,
  offlineEditAllowed,
} from './offline-edit-draft';
import type { OfflinePage } from './offline-store';

const page: OfflinePage = {
  format: 1,
  id: 'p',
  workspaceId: 'personal',
  path: 'personal/p.mdx',
  revision: 'a'.repeat(64),
  title: 'title',
  markdown: '<Unknown keep={{ value: "中文🙂" }} />\n',
  frontmatter: {
    id: 'p',
    title: 'title',
    custom: { keep: true },
    published: false,
  },
  savedAt: '2026-11-15T00:00:00Z',
  bytes: 100,
  omitted: 0,
  html: '',
  assets: [],
};
test('offline drafts preserve an immutable base and isolate the normal writer slot', () => {
  const draft = createOfflineEditDraft(page, 's');
  expect(draft.key).not.toBe(draftKey(page.id, 's'));
  expect(draft.base).toEqual({
    revision: page.revision,
    markdown: page.markdown,
    frontmatter: page.frontmatter,
  });
  draft.markdown += 'edit';
  expect(page.markdown).not.toContain('edit');
  expect(isOfflineEditDraft(draft)).toBe(true);
  const fork = createOfflineEditDraft(page, 'another', draft);
  expect(fork.key).not.toBe(draft.key);
  expect(fork.restoredFrom).toContainEqual({
    key: draft.key,
    version: draft.version,
  });
  expect(fork.base).toEqual(draft.base);
});
test('locked, removed or incomplete copies cannot start offline edits', () => {
  for (const candidate of [
    { ...page, frontmatter: { ...page.frontmatter, locked: true } },
    { ...page, frontmatter: { ...page.frontmatter, deletedAt: 'now' } },
    { ...page, frontmatter: {} },
    { ...page, revision: '' },
  ]) {
    expect(offlineEditAllowed(candidate)).toBe(false);
    expect(() => createOfflineEditDraft(candidate, 's')).toThrow();
  }
});
test('unknown offline formats and records carrying receipts or merge proposals stay untouched', () => {
  const draft = createOfflineEditDraft(page, 's');
  for (const patch of [
    { offlineEdit: { version: 2 } },
    { pendingSave: {} },
    { mergeDraft: {} },
    { recoveryCopy: {} },
    { retained: true },
  ]) {
    const unknown = { ...draft, ...patch };
    expect(isOfflineEditDraft(unknown)).toBe(false);
    expect(() => createOfflineEditDraft(page, 'other', unknown)).toThrow();
  }
});
test('offline edits always require explicit review, even if a session happens to match', () => {
  const draft = createOfflineEditDraft(page, 's');
  expect(
    decideDraft(
      [draft],
      {
        id: page.id,
        revision: page.revision,
        markdown: page.markdown,
        form: {},
      },
      draft.session
    ).action
  ).toBe('offer');
  const snapshot = {
    revision: page.revision,
    markdown: page.markdown,
    frontmatter: page.frontmatter,
  };
  expect(
    planDraftResume(
      draft,
      draft.session,
      { id: page.id, workspaceId: page.workspaceId, snapshot },
      snapshot
    )
  ).toBeUndefined();
});

test('untitled copies keep an empty form title instead of renaming the source', () => {
  const draft = createOfflineEditDraft(
    { ...page, frontmatter: { id: page.id, custom: { keep: true } } },
    's'
  );
  expect(draft.form.title).toBe('');
  expect(isOfflineEditDraft(draft)).toBe(true);
});
