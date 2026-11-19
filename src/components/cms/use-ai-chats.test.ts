import { describe, expect, it } from 'vitest';
import { type AiChatSummary, listedChats } from './use-ai-chats';

const chat = (id: string, title: string, messages: number): AiChatSummary => ({
  id,
  title,
  messages,
  updatedAt: '2026-11-17T00:00:00.000Z',
});

describe('listedChats', () => {
  it('drops chats that have neither messages nor a title', () => {
    const chats = [
      chat('used', '', 2),
      chat('named', '標題', 0),
      chat('blank', '   ', 0),
      chat('empty', '', 0),
    ];
    expect(listedChats(chats).map((item) => item.id)).toEqual([
      'used',
      'named',
    ]);
  });

  it('keeps the given order', () => {
    const chats = [chat('b', 'B', 1), chat('a', 'A', 1)];
    expect(listedChats(chats)).toEqual(chats);
  });
});
