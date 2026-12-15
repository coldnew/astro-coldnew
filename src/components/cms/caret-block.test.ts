import { expect, test, vi } from 'vitest';
import { syncPathToCaret } from './caret-block';

function setup(current: number | null) {
  const editor = {
    path: { current },
    setPath: vi.fn(),
    getEditorValue: () => ({ b2: { meta: { order: 1 } } }),
  };
  const caret = (id: string | null) => ({
    closest: () => (id ? { getAttribute: () => id } : null),
  });
  return { editor, caret };
}

test('points a stale or empty path at the caret block', () => {
  const { editor, caret } = setup(null);
  syncPathToCaret(editor as never, caret('b2') as never);
  expect(editor.setPath).toHaveBeenCalledWith({ current: 1 });
});

test('leaves the path alone when it already matches or the caret is outside a block', () => {
  const { editor, caret } = setup(1);
  syncPathToCaret(editor as never, caret('b2') as never);
  syncPathToCaret(editor as never, caret(null) as never);
  syncPathToCaret(editor as never, caret('gone') as never);
  syncPathToCaret(editor as never, null);
  expect(editor.setPath).not.toHaveBeenCalled();
});
