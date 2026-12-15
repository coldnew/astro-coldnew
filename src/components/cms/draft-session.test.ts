import { expect, test, vi } from 'vitest';
import { canReuseDraftSession, draftWriterGone } from './draft-session';

test('exclusive lifetime evidence permits reload without an unreliable pagehide handoff', () => {
  expect(
    canReuseDraftSession(
      { owner: 'old', leased: true },
      false,
      undefined,
      'held'
    )
  ).toBe(true);
  expect(
    canReuseDraftSession(
      { owner: 'old', leased: true },
      false,
      undefined,
      'busy'
    )
  ).toBe(false);
  expect(
    canReuseDraftSession(
      { owner: 'old', leased: true },
      false,
      undefined,
      'unsupported'
    )
  ).toBe(false);
});
test('legacy live namespaces and copied handoffs cannot bypass an occupied lease', () => {
  expect(
    canReuseDraftSession({ owner: 'legacy' }, false, undefined, 'held')
  ).toBe(false);
  expect(
    canReuseDraftSession({ owner: 'old', leased: true }, false, 'old', 'busy')
  ).toBe(false);
  expect(
    canReuseDraftSession(
      { owner: 'new', leased: true },
      false,
      'old',
      'unsupported'
    )
  ).toBe(false);
  expect(
    canReuseDraftSession({ owner: 'old' }, false, 'old', 'unsupported')
  ).toBe(true);
});
test('only this document newly generated namespace can initialize without a predecessor', () => {
  expect(canReuseDraftSession(undefined, true, undefined, 'held')).toBe(true);
  expect(canReuseDraftSession(undefined, false, undefined, 'held')).toBe(false);
  expect(canReuseDraftSession(undefined, true, undefined, 'busy')).toBe(false);
});

test('without Web Locks (plain-HTTP LAN), a stale heartbeat marks the writer gone', async () => {
  const now = Date.now();
  const data: Record<string, string> = {
    'notes-draft-alive:fresh': String(now - 5_000),
    'notes-draft-alive:stale': String(now - 60_000),
  };
  const storage = {
    getItem: (key: string) => data[key] ?? null,
  };
  vi.stubGlobal('navigator', {});
  vi.stubGlobal(
    'localStorage',
    new Proxy(storage, {
      ownKeys: () => Object.keys(data),
      getOwnPropertyDescriptor: () => ({
        enumerable: true,
        configurable: true,
      }),
    })
  );
  const gone = await draftWriterGone();
  expect(gone?.('fresh')).toBe(false);
  expect(gone?.('stale')).toBe(true);
  expect(gone?.('never-beat')).toBe(true);
  vi.stubGlobal('navigator', {
    locks: {
      query: async () => ({ held: [{ name: 'notes-draft-owner:stale' }] }),
    },
  });
  expect((await draftWriterGone())?.('stale')).toBe(false);
  vi.unstubAllGlobals();
});
