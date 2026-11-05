import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createAiService } from './ai-service.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function fixture(
  fetchImpl = async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content: '草稿' } }] })
    )
) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-'));
  roots.push(root);
  const ai = createAiService(root, { fetchImpl });
  const initial = await ai.settings();
  const settings = await ai.save({
    ...initial,
    enabled: true,
    model: 'local-model',
    apiKey: 'secret-marker',
  });
  return { ai, root, settings };
}
test('settings redact secrets, preserve blank keys, clear explicitly and reject stale writes', async () => {
  const { ai, root, settings } = await fixture();
  expect(JSON.stringify(settings)).not.toContain('secret-marker');
  expect(settings.hasApiKey).toBe(true);
  expect(
    (await stat(path.join(root, 'server-settings.json'))).mode & 0o777
  ).toBe(0o600);
  const next = await ai.save({ ...settings, model: 'changed', apiKey: '' });
  expect(
    JSON.parse(await readFile(path.join(root, 'server-settings.json'), 'utf8'))
      .apiKey
  ).toBe('secret-marker');
  await expect(ai.save({ ...settings, model: 'stale' })).rejects.toMatchObject({
    status: 409,
  });
  expect((await ai.save({ ...next, clearApiKey: true })).hasApiKey).toBe(false);
});
test('proxy adds server credential and only sends requested context', async () => {
  let request: RequestInit | undefined;
  const { ai } = await fixture(async (_url: unknown, init: RequestInit) => {
    request = init;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '建議文字' } }] })
    );
  });
  expect(
    await ai.generate({ instruction: '摘要', context: '單篇私人筆記' })
  ).toEqual({ text: '建議文字' });
  expect(request?.headers).toMatchObject({
    Authorization: 'Bearer secret-marker',
  });
  const body = JSON.parse(request?.body as string);
  expect(body.messages[1].content).toContain('單篇私人筆記');
  expect(body.store).toBe(false);
  expect(body).not.toHaveProperty('tools');
});
test('provider errors never expose upstream response or credentials', async () => {
  const { ai } = await fixture(
    async () => new Response('secret-marker provider details', { status: 401 })
  );
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toThrow('HTTP 401');
});
test('reject invalid URLs, oversized input and malformed or truncated responses', async () => {
  const { ai, settings } = await fixture(
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            { message: { content: 'incomplete' }, finish_reason: 'length' },
          ],
        })
      )
  );
  await expect(
    ai.save({ ...settings, endpoint: 'file:///tmp/key' })
  ).rejects.toThrow('HTTP(S)');
  await expect(
    ai.generate({ instruction: '摘要', context: 'x'.repeat(80001) })
  ).rejects.toThrow('長度');
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toThrow('長度限制');
});
