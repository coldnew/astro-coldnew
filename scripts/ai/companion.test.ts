import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createCompanion, parseReply } from './companion.mjs';

test('parseReply: the face, the words and what to remember, tags never spoken', () => {
  expect(parseReply('[happy] 真的嗎？太好了！[記住：喜歡吃拉麵]')).toEqual({
    emotion: 'happy',
    text: '真的嗎？太好了！',
    remember: ['喜歡吃拉麵'],
  });
  expect(parseReply('沒有標籤')).toEqual({
    emotion: 'neutral',
    text: '沒有標籤',
    remember: [],
  });
  expect(parseReply('[dancing] 嗯 [shy]').text).toBe('嗯');
  expect(parseReply('[dancing] 嗯').emotion).toBe('neutral');
});

test('say: keeps the chat and memory as files; a touch is said in words; failure keeps the words', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-'));
  const asked: Record<string, unknown>[] = [];
  let fail = false;
  const companion = createCompanion({
    root,
    now: () => new Date('2026-12-31T10:00:00Z'),
    generate: async (request) => {
      asked.push(request);
      if (fail) throw new Error('模型離線');
      return { text: '[shy] 嘿嘿，謝謝你。[記住：養了一隻貓叫麻糬]' };
    },
  });
  expect(await companion.name()).toBe('若葉');
  const first = await companion.say({ text: '我家的貓叫麻糬' });
  expect(first.emotion).toBe('shy');
  expect(first.chat.messages.at(-1)?.content).toBe('嘿嘿，謝謝你。');
  expect(await readFile(path.join(root, 'memory.md'), 'utf8')).toBe(
    '- 2026-12-31 養了一隻貓叫麻糬\n'
  );

  const touched = await companion.say({ touch: 'head' });
  expect(touched.chat.id).toBe(first.chat.id);
  expect(String(asked[1].instruction)).toContain('摸了摸你的頭');
  expect(String(asked[1].context)).toContain('養了一隻貓叫麻糬');
  expect(asked[1].history).toHaveLength(2);

  fail = true;
  const failed = await companion.say({ text: '在嗎' });
  expect(failed.chat.messages.at(-2)?.content).toBe('在嗎');
  expect(failed.chat.messages.at(-1)?.error).toBe('模型離線');
  await expect(companion.say({ text: ' ' })).rejects.toThrow('請輸入');
});
