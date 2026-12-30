import { afterEach, expect, test, vi } from 'vitest';
import { readCopyKey } from './read-copies';

afterEach(() => vi.unstubAllGlobals());

test('keeps copies only of the listed same-origin reads', () => {
  vi.stubGlobal('location', { origin: 'https://notes.test' });
  expect(readCopyKey('/api/workspace/backlinks?path=a.mdx')).toBe(
    'notes:/api/workspace/backlinks?path=a.mdx'
  );
  expect(readCopyKey('/api/workspace/database?id=d')).toBe(
    'notes:/api/workspace/database?id=d'
  );
  expect(
    readCopyKey('/api/workspace/bookmark', {
      method: 'POST',
      body: '{"url":"https://x.test"}',
    })
  ).toBe('notes:bookmark:{"url":"https://x.test"}');
  // Writes, other routes and other origins are never answered from a copy.
  expect(
    readCopyKey('/api/workspace/database/schema', {
      method: 'POST',
      body: '{}',
    })
  ).toBeUndefined();
  expect(readCopyKey('/api/workspace/databases')).toBeUndefined();
  expect(
    readCopyKey('/api/workspace/save', { method: 'POST' })
  ).toBeUndefined();
  expect(
    readCopyKey('https://other.test/api/workspace/search?q=x')
  ).toBeUndefined();
});
