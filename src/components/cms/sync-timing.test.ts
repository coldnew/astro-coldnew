import { afterEach, expect, test, vi } from 'vitest';
import { traceSync } from './sync-timing';

afterEach(() => vi.unstubAllGlobals());
test('is disabled by default and tolerates unavailable browser storage', () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal('sessionStorage', { getItem: () => null });
  traceSync('input');
  expect(window.__notesSyncTiming).toBeUndefined();
  vi.stubGlobal('sessionStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
  });
  traceSync('input');
  expect(window.__notesSyncTiming).toBeUndefined();
});
test('keeps only bounded opaque identifiers and allowlisted timing fields', () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal('sessionStorage', { getItem: () => '1' });
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const fields = {
    requestId: 'PRIVATE TITLE',
    revision: '/private/path',
    reason: 'PRIVATE BODY',
    kind: 'unknown',
    duration: Number.NaN,
  };
  traceSync('input', fields as never);
  expect(window.__notesSyncTiming?.[0]).toEqual({
    phase: 'input',
    at: expect.any(Number),
    visibility: 'visible',
  });
  for (let i = 0; i < 300; i++)
    traceSync('confirmed', {
      requestId: 'bfc3b15e-1049-4069-967a-3f7abb26124f',
      revision: 'a'.repeat(64),
    });
  expect(window.__notesSyncTiming).toHaveLength(256);
  expect(JSON.stringify(window.__notesSyncTiming)).not.toContain('PRIVATE');
});
