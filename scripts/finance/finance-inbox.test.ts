import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { createFinanceInbox } from './finance-inbox.mjs';

const context = async () => ({
  accounts: [
    { id: 'cash', name: '錢包' },
    { id: 'cathay', name: '國泰世華信用卡' },
  ],
  categories: [{ path: '飲食/午餐', kind: 'expense' }],
});
const ANSWER = {
  text: '{"transactions":[{"kind":"expense","amount":"180","date":"昨天","payee":"全家","category":"支出：飲食/午餐","account":"國泰"}]}',
};

it('keeps a sentence, reads it later with its own day, and survives a restart', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'inbox-'));
  const sent: string[] = [];
  let down = true;
  const generate = (async (request: { context: string }) => {
    sent.push(request.context);
    if (down) throw new Error('無法連線到理財 AI 模型');
    return ANSWER;
  }) as never;
  const inbox = createFinanceInbox({
    dir,
    generate,
    context,
    limits: async () => ({ attempts: 3, delay: 150 }),
  });
  // A question wants an answer now: not kept.
  expect(
    await inbox.add('w', { text: '這個月吃飯花多少？', today: '2026-12-20' })
  ).toEqual({
    question: true,
  });
  const { item } = (await inbox.add('w', {
    text: '昨天全家午餐 180 刷國泰',
    today: '2026-12-20',
    defaultAccountId: 'cash',
  })) as { item: { id: string } };
  await inbox.idle();
  // The model was down: failed, and retried on its own a little later.
  expect((await inbox.list('w')).items[0]).toMatchObject({
    status: 'failed',
    attempts: 1,
  });
  down = false;
  await new Promise((resolve) => setTimeout(resolve, 250));
  await inbox.idle();
  const ready = (await inbox.list('w')).items[0];
  expect(ready).toMatchObject({ id: item.id, status: 'ready', error: '' });
  // Each reading is logged: the refused one, then the model's reply.
  expect(ready.log.map((entry: { error: string }) => entry.error)).toEqual([
    '無法連線到理財 AI 模型',
    '',
  ]);
  expect(ready.log[1].reply).toBe(ANSWER.text);
  // 「昨天」 is the day before it was sent, not the day it was read.
  expect(ready.drafts[0]).toMatchObject({
    amount: '180',
    date: '2026-12-19',
    accountId: 'cathay',
  });
  // Names only went to the model.
  expect(JSON.parse(sent.at(-1) ?? '{}').accounts).toEqual([
    '錢包',
    '國泰世華信用卡',
  ]);
  // Another workspace sees nothing; a fresh inbox reads the same file.
  expect((await inbox.list('other')).items).toEqual([]);
  const again = createFinanceInbox({ dir, generate, context });
  expect((await again.list('w')).items[0].status).toBe('ready');
  await again.remove('w', item.id);
  expect((await again.list('w')).items).toEqual([]);
  // A second removal (an offline device resending) is already done.
  await expect(again.remove('w', item.id)).resolves.toEqual({ ok: true });
});

it('keeps a receipt photo until it is attached or removed', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'inbox-'));
  let images: string[] = [];
  const generate = (async (request: { images?: string[] }) => {
    images = request.images ?? [];
    return {
      text: '{"transactions":[{"kind":"expense","amount":"438","date":"115/12/20","payee":"全聯","category":"飲食/午餐"}]}',
    };
  }) as never;
  const inbox = createFinanceInbox({ dir, generate, context });
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64')}`;
  await expect(
    inbox.add('w', { image: 'data:image/png;base64,iVBO', today: '2026-12-20' })
  ).rejects.toThrow('JPEG');
  await expect(
    inbox.add('w', { text: 'x', image: jpeg, today: '2026-12-20' })
  ).rejects.toThrow('一句話或附一張照片');
  const { item } = (await inbox.add('w', {
    image: jpeg,
    today: '2026-12-21',
  })) as { item: { id: string } };
  await inbox.idle();
  expect(images).toEqual([jpeg]);
  expect((await inbox.list('w')).items[0].drafts[0]).toMatchObject({
    amount: '438',
    date: '2026-12-20',
  });
  expect(await inbox.photo('w', item.id)).toEqual(
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])
  );
  await inbox.remove('w', item.id);
  expect(await readdir(dir)).toEqual(['inbox.json']);
  expect(
    JSON.parse(await readFile(path.join(dir, 'inbox.json'), 'utf8')).items
  ).toEqual([]);
});
