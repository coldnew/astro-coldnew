import { describe, expect, it, vi } from 'vitest';
import { handleBlockMoveKeys, handleListTabKey } from './block-move-keys';

const key = (name: string, extra: Record<string, boolean> = {}) => ({
  key: name,
  shiftKey: false,
  metaKey: true,
  ctrlKey: false,
  altKey: false,
  preventDefault: vi.fn(),
  stopPropagation: vi.fn(),
  ...extra,
});
const editorWith = () =>
  ({
    getEditorValue: () => ({
      a: { meta: { order: 0 } },
      b: { meta: { order: 1 } },
    }),
    duplicateBlock: vi.fn(),
    moveBlock: vi.fn(),
    focusBlock: vi.fn(),
  }) as any;

vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());

describe('handleBlockMoveKeys', () => {
  it('duplicates on ⌘D', () => {
    const editor = editorWith();
    expect(handleBlockMoveKeys(key('d'), editor, 'a')).toBe(true);
    expect(editor.duplicateBlock).toHaveBeenCalledWith({
      blockId: 'a',
      focus: true,
    });
  });
  it('moves down, and stays put at the edge but keeps the key', () => {
    const editor = editorWith();
    handleBlockMoveKeys(key('ArrowDown', { shiftKey: true }), editor, 'a');
    expect(editor.moveBlock).toHaveBeenCalledWith('a', 1);
    expect(editor.focusBlock).toHaveBeenCalledWith('a', {
      waitExecution: false,
    });
    const up = key('ArrowUp', { shiftKey: true });
    expect(handleBlockMoveKeys(up, editor, 'a')).toBe(true);
    expect(editor.moveBlock).toHaveBeenCalledTimes(1);
    expect(up.preventDefault).toHaveBeenCalled();
  });
  it('leaves other keys and unknown blocks alone', () => {
    const editor = editorWith();
    expect(handleBlockMoveKeys(key('d', { metaKey: false }), editor, 'a')).toBe(
      false
    );
    expect(handleBlockMoveKeys(key('d', { altKey: true }), editor, 'a')).toBe(
      false
    );
    expect(handleBlockMoveKeys(key('d'), editor, 'zz')).toBe(false);
    expect(handleBlockMoveKeys(key('d'), editor, undefined)).toBe(false);
  });
});

describe('handleListTabKey', () => {
  const lists = () =>
    ({
      getEditorValue: () => ({
        l: { id: 'l', type: 'BulletedList' },
        p: { id: 'p', type: 'Paragraph' },
      }),
      increaseBlockDepth: vi.fn(),
      decreaseBlockDepth: vi.fn(),
    }) as any;
  it('indents and outdents list items only', () => {
    const editor = lists();
    const tab = { ...key('Tab'), metaKey: false };
    expect(handleListTabKey(tab, editor, 'l')).toBe(true);
    expect(editor.increaseBlockDepth).toHaveBeenCalledWith({ blockId: 'l' });
    handleListTabKey({ ...tab, shiftKey: true }, editor, 'l');
    expect(editor.decreaseBlockDepth).toHaveBeenCalledWith({ blockId: 'l' });
    expect(handleListTabKey(tab, editor, 'p')).toBe(false);
    expect(handleListTabKey(key('Tab'), editor, 'l')).toBe(false);
  });
});
