import { describe, expect, it, vi } from 'vitest';
import {
  type QuickCommandActions,
  type QuickCommandState,
  quickCommandList,
} from './quick-commands';

const state: QuickCommandState = {
  templates: [],
  finance: false,
  pageOpen: false,
  visual: true,
  fullWidth: false,
  locked: false,
  dark: false,
};
// Every action is a mock, made on first use.
const run = new Proxy({} as Record<string, unknown>, {
  get: (cache, name: string) => (cache[name] ??= vi.fn()),
}) as unknown as QuickCommandActions;
const ids = (patch: Partial<QuickCommandState>) =>
  quickCommandList({ ...state, ...patch }, run).map((command) => command.id);

describe('quickCommandList', () => {
  it('shows page commands only with a page open, inline AI only in visual mode', () => {
    expect(ids({})).not.toContain('find');
    expect(ids({ pageOpen: true })).toContain('inline-ai');
    expect(ids({ pageOpen: true, visual: false })).not.toContain('inline-ai');
  });
  it('shows finance only with the feature and lists templates', () => {
    expect(ids({})).not.toContain('finance');
    expect(ids({ finance: true })).toEqual(
      expect.arrayContaining(['finance', 'finance-entry'])
    );
    const list = quickCommandList(
      { ...state, templates: [{ id: 't', title: '' }] },
      run
    );
    const template = list.find((command) => command.id === 'template:t');
    expect(template?.label).toBe('從範本新增：未命名範本');
    template?.run();
    expect(run.newFromTemplate).toHaveBeenCalledWith('t');
  });
  it('labels toggles by the current state', () => {
    const label = (patch: Partial<QuickCommandState>, id: string) =>
      quickCommandList({ ...state, pageOpen: true, ...patch }, run).find(
        (command) => command.id === id
      )?.label;
    expect(label({ dark: true }, 'theme')).toBe('切換到淺色');
    expect(label({ locked: true }, 'lock')).toBe('解除鎖定此頁');
    expect(label({ visual: false }, 'mode')).toBe('切換到視覺編輯');
  });
});
