import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserDraftStore, DRAFT_STORE_TIMEOUT_MS } from './note-drafts';

describe('browserDraftStore with a hung IndexedDB', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('falls back to memory instead of blocking the save', async () => {
    vi.useFakeTimers();
    const open = vi.fn(() => ({}) as IDBOpenDBRequest); // never settles
    vi.stubGlobal('indexedDB', { open });
    const store = browserDraftStore();
    const draft = { key: 'k', page: 'p', markdown: 'x' } as never;
    const put = store.put(draft);
    await vi.advanceTimersByTimeAsync(DRAFT_STORE_TIMEOUT_MS);
    await put;
    expect(store.isPersistent?.()).toBe(false);
    // The dead connection is dropped, so the next write tries to reopen.
    void store.put(draft);
    await vi.advanceTimersByTimeAsync(0);
    expect(open).toHaveBeenCalledTimes(2);
  });
});
