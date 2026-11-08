import { expect, test } from 'vitest';
import {
  assertSaveConfirmation,
  noteSaveState,
  type SaveStateInput,
} from './save-state';

const saved: SaveStateInput = {
  dirty: false,
  saving: false,
  conflict: false,
  invalid: false,
  revision: 'confirmed',
  failed: false,
  local: 'idle',
  draftMatches: false,
};
test('saved requires a server revision, independently of publication or other operation messages', () => {
  expect(noteSaveState(saved)).toEqual({ phase: 'saved', text: '筆記已儲存' });
  expect(noteSaveState({ ...saved, revision: undefined }).phase).toBe('dirty');
  expect(noteSaveState({ ...saved, saving: true }).phase).toBe('saving');
});
test('a newer edit or stale local snapshot cannot be claimed saved or durably recovered', () => {
  expect(
    noteSaveState({
      ...saved,
      dirty: true,
      local: 'stored',
      draftMatches: true,
    }).text
  ).toBe('尚未儲存 · 已暫存在此裝置');
  expect(
    noteSaveState({
      ...saved,
      dirty: true,
      local: 'stored',
      draftMatches: false,
    }).text
  ).toBe('尚未儲存');
  expect(
    noteSaveState({ ...saved, dirty: true, local: 'failed' }).text
  ).toContain('無法暫存');
  expect(noteSaveState({ ...saved, dirty: true, failed: true }).phase).toBe(
    'failed'
  );
});
test('conflict and invalid MDX remain explicit unsaved states', () => {
  expect(noteSaveState({ ...saved, conflict: true }).phase).toBe('conflict');
  expect(noteSaveState({ ...saved, invalid: true }).phase).toBe('invalid');
});
test('save acknowledgements require document identity, workspace and a valid revision', () => {
  const post = {
    id: 'p',
    path: 'personal/a.mdx',
    revision: 'a'.repeat(64),
    workspaceId: 'personal',
    markdown: 'body',
    frontmatter: {},
    previewUrl: '/preview',
  };
  expect(() =>
    assertSaveConfirmation(post, { id: 'p', workspaceId: 'personal' })
  ).not.toThrow();
  for (const patch of [
    { revision: '' },
    { revision: undefined },
    { id: 'other' },
    { workspaceId: 'blog' },
    { frontmatter: [] },
    { markdown: undefined },
  ])
    expect(() =>
      assertSaveConfirmation(
        { ...post, ...patch },
        { id: 'p', workspaceId: 'personal' }
      )
    ).toThrow('完成狀態尚未確認');
});
