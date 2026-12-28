import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import {
  createDiaryChats,
  diaryContext,
  questionTerms,
} from './diary-chat.mjs';

test('questions become words, with Chinese as character pairs', () => {
  expect(questionTerms('那家拉麵店叫什麼? Tokyo 2')).toEqual([
    '那家',
    '家拉',
    '拉麵',
    '麵店',
    '店叫',
    '叫什',
    '什麼',
    'tokyo',
  ]);
});

test('the context keeps the most related days, else the latest', () => {
  const entries = [
    { day: '2026-12-27', markdown: '上班' },
    { day: '2026-12-20', markdown: '去吃拉麵，店叫一蘭 ![](./a.jpg)' },
    { day: '2026-12-10', markdown: '拉麵' },
  ];
  const context = diaryContext(entries, '那家拉麵店叫什麼');
  expect(context.split('\n\n').map((part) => part.slice(1, 11))).toEqual([
    '2026-12-20',
    '2026-12-10',
  ]);
  expect(context).not.toContain('a.jpg');
  expect(diaryContext(entries, '天氣')).toMatch(/^\[2026-12-27\]/);
  // The question just written to today does not make today the answer.
  const recorded = [
    { day: '2026-12-28', markdown: '13:43 那家拉麵店叫什麼' },
    ...entries,
  ];
  expect(diaryContext(recorded, '那家拉麵店叫什麼')).toMatch(/^\[2026-12-20\]/);
  expect(diaryContext(recorded, '那家拉麵店叫什麼')).not.toContain(
    '2026-12-28'
  );
});

test('asking uses only the private model and writes nothing but the chat', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'diary-chat-'));
  const requests: Record<string, unknown>[] = [];
  const chats = createDiaryChats({
    pages: root,
    written: async () => [{ day: '2026-12-20', markdown: '吃拉麵' }],
    generate: async (request) => {
      requests.push(request);
      return { text: '一蘭 [2026-12-20]' };
    },
  });
  const first = await chats.ask('w', { question: '拉麵?' });
  expect(first.messages.map((m) => [m.role, m.content])).toEqual([
    ['user', '拉麵?'],
    ['assistant', '一蘭 [2026-12-20]'],
  ]);
  expect(requests[0]).toMatchObject({ use: 'finance' });
  expect(String(requests[0].context)).toContain('[2026-12-20]');
  const second = await chats.ask('w', { chatId: first.id, question: '好吃嗎' });
  expect(requests[1].history).toHaveLength(2);
  expect(second.messages).toHaveLength(4);
  expect(await readdir(path.join(root, 'w'))).toEqual(['.chats']);
  expect(await chats.list('other')).toEqual([]);
});

test('a greeting opens the chat, and a failed answer is kept as an error', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'diary-chat-'));
  const chats = createDiaryChats({
    pages: root,
    written: async () => [],
    generate: async () => {
      throw new Error('私人 AI 沒有回應');
    },
  });
  const chat = await chats.ask('w', {
    question: '很漂亮',
    greeting: '公園怎麼樣？',
  });
  expect(chat.messages.map((m) => [m.role, m.content, m.error])).toEqual([
    ['assistant', '公園怎麼樣？', undefined],
    ['user', '很漂亮', undefined],
    ['assistant', '', '私人 AI 沒有回應'],
  ]);
});
