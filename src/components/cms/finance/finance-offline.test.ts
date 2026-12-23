import { beforeEach, expect, it } from 'vitest';
import { enqueue, flush, outbox } from './finance-offline';

// Node has no localStorage: a Map stands in.
const memory = new Map<string, string>();
globalThis.localStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
} as Storage;
beforeEach(() => localStorage.clear());

it('sends waiting entries in order and keeps them while unreachable', async () => {
  enqueue('w', '/transactions', { id: 'a' });
  enqueue('w', '/inbox', { id: 'b' });
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  expect(await flush('w', offline)).toBe(0);
  expect(outbox('w')).toHaveLength(2);
  const seen: unknown[] = [];
  expect(
    await flush('w', async (_route, payload) => {
      seen.push(payload.id);
    })
  ).toBe(2);
  expect(seen).toEqual(['a', 'b']);
  expect(outbox('w')).toEqual([]);
});

it('keeps an entry the server refuses, with its reason, and goes on', async () => {
  enqueue('w', '/transactions', { id: 'bad' });
  enqueue('w', '/transactions', { id: 'good' });
  const sent = await flush('w', async (_route, payload) => {
    if (payload.id === 'bad') throw new Error('金額無效');
  });
  expect(sent).toBe(1);
  expect(outbox('w')).toMatchObject([
    { payload: { id: 'bad' }, error: '金額無效' },
  ]);
});
