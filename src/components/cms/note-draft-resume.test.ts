import { expect, test, vi } from 'vitest';
import { persistDraftResume, planDraftResume } from './note-draft-resume';
import { draftKey, memoryDraftStore, type NoteDraft } from './note-drafts';

const base = {
  revision: 'r1',
  markdown: 'First.\n\nSecond.\n',
  frontmatter: {
    id: 'p',
    workspaceId: 'w',
    title: 'Title',
    custom: { keep: true },
  },
};
const draft: NoteDraft = {
  key: 'p|s',
  page: 'p',
  session: 's',
  workspaceId: 'w',
  path: 'w/title.mdx',
  baseRevision: 'r1',
  base,
  markdown: 'Local.\n\nSecond.\n',
  form: { title: 'Title', workspaceId: 'w' },
  updatedAt: '2026-11-15',
  version: 'v1',
};
const local = { ...base, markdown: draft.markdown };
const remote = {
  id: 'p',
  workspaceId: 'w',
  snapshot: {
    ...base,
    revision: 'r2',
    markdown: 'First.\n\nRemote.\n',
  },
};

test('rebases only the owned draft, retaining raw source and unknown frontmatter', () => {
  expect(planDraftResume(draft, 's', remote, local)).toEqual({
    revision: 'r2',
    markdown: 'Local.\n\nRemote.\n',
    frontmatter: base.frontmatter,
  });
  expect(planDraftResume(draft, 'other', remote, local)).toBeUndefined();
  expect(
    planDraftResume({ ...draft, key: 'wrong' }, 's', remote, local)
  ).toBeUndefined();
});
test('overlap, missing base and changed protected metadata require review', () => {
  expect(
    planDraftResume(
      draft,
      's',
      {
        ...remote,
        snapshot: { ...remote.snapshot, markdown: 'Overlap.\n\nSecond.\n' },
      },
      local
    )
  ).toBeUndefined();
  for (const change of [
    { base: undefined },
    { base: { version: 99 } },
    { baseRevision: 'other' },
    { retained: true },
    { pendingSave: {} },
    { mergeDraft: {} },
    { recoveryCopy: {} },
    { workspaceId: 'other' },
  ])
    expect(
      planDraftResume({ ...draft, ...change }, 's', remote, local)
    ).toBeUndefined();
  for (const metadata of [
    { locked: true },
    { deletedAt: 'today' },
    { published: true },
  ])
    expect(
      planDraftResume(
        draft,
        's',
        {
          ...remote,
          snapshot: {
            ...remote.snapshot,
            frontmatter: { ...base.frontmatter, ...metadata },
          },
        },
        local
      )
    ).toBeUndefined();
  expect(
    planDraftResume(draft, 's', { ...remote, id: 'replacement' }, local)
  ).toBeUndefined();
});
test('durable compare-and-swap retains a backup before adopting a continuation', async () => {
  const store = memoryDraftStore();
  store.isPersistent = () => true; // Exercise the transaction contract without a browser.
  await store.put(draft);
  const backup = {
    ...draft,
    key: draftKey('p', 'backup'),
    session: 'backup',
    retained: true,
  };
  const next = { ...draft, markdown: 'Local.\n\nRemote.\n', version: 'v2' };
  expect(await persistDraftResume(store, draft, next, backup)).toBe(true);
  expect(await store.list()).toEqual([next, backup]);
  expect(await store.replaceIf(draft, { ...next, markdown: 'stale' })).toBe(
    false
  );
  expect((await store.list())[0]).toEqual(next);
});
test('failed persistence or concurrent edits never authorize a continuation', async () => {
  const store = memoryDraftStore();
  await store.put(draft);
  const backup = {
    ...draft,
    key: 'p|backup',
    session: 'backup',
    retained: true,
  };
  const next = { ...draft, markdown: 'merged' };
  expect(await persistDraftResume(store, draft, next, backup)).toBe(false);
  store.isPersistent = () => true;
  const archive = store.archiveIf;
  store.archiveIf = async (...args) => {
    const result = await archive(...args);
    await store.put({ ...draft, markdown: 'newer input' });
    return result;
  };
  expect(await persistDraftResume(store, draft, next, backup)).toBe(false);
  expect((await store.list())[0].markdown).toBe('newer input');
  expect((await store.list())[1]).toEqual(backup);
  store.replaceIf = vi.fn(async () => {
    throw new Error('IDB failed');
  });
  store.archiveIf = archive;
  const newest = (await store.list())[0];
  await expect(
    persistDraftResume(store, newest, next, {
      ...backup,
      key: 'p|backup2',
      session: 'backup2',
    })
  ).rejects.toThrow('IDB failed');
  expect((await store.list())[0]).toEqual(newest);
});
