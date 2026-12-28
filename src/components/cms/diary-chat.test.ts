import { beforeEach, expect, test, vi } from 'vitest';
import {
  chatTime,
  flushDiaryQueue,
  queueDiaryMessage,
  readDiaryQueue,
} from './DiaryChat';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  removeItem: (key: string) => store.delete(key),
});
beforeEach(() => store.clear());

const message = (text: string) => ({
  workspaceId: 'personal',
  day: '2026-12-28',
  time: '09:00',
  text,
});

test('queued messages go in order; a refused one is dropped, a lost connection keeps the rest', async () => {
  for (const text of ['a', 'refused', 'b', 'c'])
    queueDiaryMessage(message(text));
  const sent: string[] = [];
  const count = await flushDiaryQueue(async ({ text }) => {
    if (text === 'refused')
      throw Object.assign(new Error('bad'), { status: 400 });
    if (text === 'c') throw new TypeError('Failed to fetch');
    sent.push(text);
  });
  expect([count, sent]).toEqual([2, ['a', 'b']]);
  expect(readDiaryQueue().map((m) => m.text)).toEqual(['c']);
  await flushDiaryQueue(async () => {});
  expect(readDiaryQueue()).toEqual([]);
});

test('chatTime is HH:MM in local time', () => {
  expect(chatTime(new Date(2026, 11, 28, 7, 5))).toBe('07:05');
});
