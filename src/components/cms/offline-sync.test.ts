import { expect, test } from 'vitest';
import { createOfflineEditDraft } from './offline-edit-draft';
import type { OfflinePage } from './offline-store';
import {
  createOfflineNewDraft,
  isAbandonedNewDraft,
  offlineSave,
  offlineSyncAction,
  pendingSyncTitles,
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

test('a closed editor window’s unsaved new note is saved in the background', () => {
  const draft = {
    key: 'new:a|s1',
    page: 'new:a',
    session: 's1',
    workspaceId: 'personal',
    path: '',
    markdown: 'typed offline',
    form: { title: '離線', workspaceId: 'personal' },
    updatedAt: '2026-12-16T00:00:00.000Z',
    version: 'v1',
  };
  const gone = (session: string) => session === 's1';
  expect(isAbandonedNewDraft(draft, gone)).toBe(true);
  // The window is still open: it saves its own note.
  expect(isAbandonedNewDraft({ ...draft, session: 's2' }, gone)).toBe(false);
  // Empty, held for merge or recovery, or an existing page: left to the user.
  expect(
    isAbandonedNewDraft(
      { ...draft, markdown: ' ', form: { ...draft.form, title: '' } },
      gone
    )
  ).toBe(false);
  expect(isAbandonedNewDraft({ ...draft, mergeDraft: {} }, gone)).toBe(false);
  expect(isAbandonedNewDraft({ ...draft, recoveryCopy: {} }, gone)).toBe(false);
  expect(isAbandonedNewDraft({ ...draft, page: 'id-1' }, gone)).toBe(false);
  expect(
    isAbandonedNewDraft({ ...draft, pendingSave: { version: 9 } }, gone)
  ).toBe(false);
});

test('待同步 lists unsent saves, offline edits and new notes with text', () => {
  const base = { key: 'k', session: 's', workspaceId: 'w', updatedAt: '' };
  const titles = pendingSyncTitles([
    {
      ...base,
      page: 'a',
      markdown: 'x',
      form: { title: '存到一半' },
      pendingSave: {},
    },
    {
      ...base,
      page: 'b',
      markdown: 'x',
      form: { title: '離線改的' },
      offlineEdit: { version: 1 },
    },
    {
      ...base,
      page: 'new:1',
      markdown: '今天',
      form: { title: '', daily: '2026-12-10' },
    },
    { ...base, page: 'new:2', markdown: '  ', form: { title: '空白' } },
    { ...base, page: 'c', markdown: 'x', form: { title: '只是在編輯' } },
  ] as never);
  expect(titles).toEqual(['存到一半', '離線改的', '2026-12-10']);
});
