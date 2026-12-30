import { beforeEach, expect, it } from 'vitest';
import {
  enqueue,
  flush,
  outbox,
  removing,
  savedText,
  wasQueued,
} from './finance-offline';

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

it('folds offline edits and deletes of one transaction into one change', () => {
  enqueue('w', '/transactions/update', { id: 't', revision: 'r1', memo: 'a' });
  enqueue('w', '/transactions/update', { id: 't', revision: 'r1', amount: 5 });
  expect(outbox('w')).toMatchObject([
    {
      route: '/transactions/update',
      payload: { id: 't', revision: 'r1', memo: 'a', amount: 5 },
    },
  ]);
  enqueue('w', '/transaction-state', {
    id: 't',
    revision: 'r1',
    deleted: true,
  });
  expect(outbox('w')).toMatchObject([
    {
      route: '/transaction-state',
      payload: { id: 't', revision: 'r1', deleted: true },
    },
  ]);
  // Another transaction's change is its own entry.
  enqueue('w', '/transactions/update', { id: 'u', revision: 'r9', memo: 'b' });
  expect(outbox('w')).toHaveLength(2);
});

it('changes or drops an entry made offline before it is sent', () => {
  enqueue('w', '/transactions', { id: 'n', amount: 1, memo: 'x' });
  enqueue('w', '/transactions/update', { id: 'n', revision: '', amount: 2 });
  expect(outbox('w')).toMatchObject([
    { route: '/transactions', payload: { id: 'n', amount: 2, memo: 'x' } },
  ]);
  expect(outbox('w')[0].payload).not.toHaveProperty('revision');
  enqueue('w', '/transaction-state', { id: 'n', revision: '', deleted: true });
  expect(outbox('w')).toEqual([]);
});

it('keeps a change that is still unreachable when resent', async () => {
  enqueue('w', '/transactions/update', { id: 't', revision: 'r1', memo: 'a' });
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  expect(await flush('w', offline)).toBe(0);
  expect(outbox('w')).toMatchObject([{ payload: { memo: 'a' } }]);
});

it('says when a change only waits on this device', () => {
  expect(wasQueued({ queued: true })).toBe(true);
  expect(wasQueued({ ok: true })).toBe(false);
  expect(savedText('已還原', true)).toBe('已還原（離線，連線後送出）');
  expect(savedText('已還原', false)).toBe('已還原');
});

it('hides 待確認 items whose removal waits offline', () => {
  enqueue('w', '/inbox/attach', { id: 'a', transactionId: 't' });
  enqueue('w', '/inbox/remove', { id: 'a' });
  expect([...removing('w')]).toEqual(['a']);
  expect(outbox('w').map((item) => item.route)).toEqual([
    '/inbox/attach',
    '/inbox/remove',
  ]);
});
