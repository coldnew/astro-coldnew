import { expect, test } from 'vitest';
import { createOfflineEditDraft } from './offline-edit-draft';
import type { OfflinePage } from './offline-store';
import {
  createOfflineNewDraft,
  offlineSave,
  offlineSyncAction,
} from './offline-sync';

const page: OfflinePage = {
  format: 1,
  id: 'p',
  workspaceId: 'personal',
  path: 'personal/p.mdx',
  revision: 'a'.repeat(64),
  title: 'title',
  markdown: 'body\n',
  frontmatter: { id: 'p', title: 'title', custom: { keep: true } },
  savedAt: '2026-11-15T00:00:00Z',
  bytes: 10,
  omitted: 0,
  html: '',
  assets: [],
};

test('edited offline drafts are saved against their base revision, keyed by draft version', () => {
  const draft = createOfflineEditDraft(page, 's');
  expect(offlineSyncAction(draft)).toBe('drop');
  draft.markdown = 'body\nmore\n';
  expect(offlineSyncAction(draft)).toBe('save');
  const save = offlineSave(draft);
  expect(save.requestId).toBe(draft.version);
  expect(save.input).toEqual({
    path: 'personal/p.mdx',
    revision: page.revision,
    markdown: 'body\nmore\n',
    frontmatter: {},
  });
});

test('drafts with unsent attachments, receipts or no offline marker are left alone', () => {
  const draft = createOfflineEditDraft(page, 's');
  expect(
    offlineSyncAction({
      ...draft,
      markdown: '![x](offline-attachment:00000000-0000-4000-8000-000000000000)',
    })
  ).toBe('skip');
  expect(offlineSyncAction({ ...draft, offlineEdit: undefined })).toBe('skip');
  expect(offlineSyncAction({ ...draft, retained: true })).toBe('skip');
});

test('notes written offline are created with private frontmatter and no path', () => {
  const draft = createOfflineNewDraft('personal');
  expect(draft.page.startsWith('new:')).toBe(true);
  expect(offlineSyncAction(draft)).toBe('drop');
  draft.form = { ...draft.form, title: '離線' };
  draft.markdown = 'hello\n';
  expect(offlineSyncAction(draft)).toBe('save');
  const save = offlineSave(draft);
  expect(save.requestId).toBe(draft.version);
  expect(save.documentId).toBeUndefined();
  expect(save.input.path).toBeUndefined();
  expect(save.input.frontmatter).toMatchObject({
    title: '離線',
    workspaceId: 'personal',
  });
  expect(save.input.frontmatter).not.toHaveProperty('published');
  expect(offlineSyncAction({ ...draft, pendingSave: {} })).toBe('skip');
});
