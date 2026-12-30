import { describe, expect, it, vi } from 'vitest';
import { handleLinkMenuKey } from './slash-menu-keys';

const menu = { blockId: 'b', path: [0, 0], start: 3, selected: 0 };
const key = (name: string) =>
  ({ key: name, preventDefault: vi.fn(), stopPropagation: vi.fn() }) as any;
const actions = () => ({ setMenu: vi.fn(), choose: vi.fn(), dismiss: vi.fn() });

describe('handleLinkMenuKey', () => {
  it('wraps the arrows around the choices', () => {
    const a = actions();
    expect(handleLinkMenuKey(key('ArrowUp'), menu, ['x', 'y'], a)).toBe(true);
    expect(a.setMenu).toHaveBeenCalledWith({ ...menu, selected: 1 });
  });
  it('picks the highlighted choice, or closes an empty menu', () => {
    const a = actions();
    handleLinkMenuKey(key('Tab'), { ...menu, selected: 1 }, ['x', 'y'], a);
    expect(a.choose).toHaveBeenCalledWith('y');
    const b = actions();
    const enter = key('Enter');
    handleLinkMenuKey(enter, menu, [], b);
    expect(b.setMenu).toHaveBeenCalledWith(null);
    expect(enter.preventDefault).not.toHaveBeenCalled();
  });
  it('dismisses this trigger on Escape and leaves other keys', () => {
    const a = actions();
    handleLinkMenuKey(key('Escape'), menu, ['x'], a);
    expect(a.dismiss).toHaveBeenCalledWith('b:0,0:3');
    expect(handleLinkMenuKey(key('a'), menu, ['x'], actions())).toBe(false);
  });
});
