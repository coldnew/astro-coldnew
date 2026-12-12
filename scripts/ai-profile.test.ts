import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
  applyAiProfile,
  parseAiProfile,
  requestAiProfile,
  withAiProfile,
} from './ai-profile.mjs';
import { createAiService } from './ai-service.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

test('a profile keeps non-empty, bounded fields and rejects others', () => {
  expect(parseAiProfile(null)).toBeNull();
  expect(parseAiProfile({ model: ' ', instructions: '' })).toBeNull();
  expect(parseAiProfile({ model: ' fin ', instructions: '用台幣' })).toEqual({
    model: 'fin',
    instructions: '用台幣',
  });
  for (const bad of [
    'x',
    [],
    { model: 3 },
    { prompt: 'x' },
    { instructions: 'x'.repeat(4001) },
  ])
    expect(() => parseAiProfile(bad), JSON.stringify(bad)).toThrow();
  const base = { model: 'main', systemPrompt: '伺服器指令', other: 1 };
  expect(applyAiProfile(base, null)).toBe(base);
  expect(applyAiProfile(base, { instructions: '只談理財' })).toEqual({
    model: 'main',
    systemPrompt: '伺服器指令\n\n此工作區的指示：\n只談理財',
    other: 1,
  });
});

test("a request's workspace comes from its id, or its page", async () => {
  const workspaces = {
    list: async () => [
      { id: 'money', ai: { model: 'fin' } },
      { id: 'broken', ai: { model: 5 } },
      { id: 'plain' },
    ],
  };
  const store = {
    list: async () => [
      { id: 'p1', path: 'money/a.mdx', workspaceId: 'money' },
      { id: 'p2', path: 'plain/b.mdx', workspaceId: 'plain' },
    ],
  };
  const profile = (request: Record<string, unknown>) =>
    requestAiProfile(workspaces, store, request);
  expect(await profile({ workspaceId: 'money' })).toEqual({ model: 'fin' });
  expect(await profile({ pageId: 'p1' })).toEqual({ model: 'fin' });
  expect(await profile({ path: 'money/a.mdx' })).toEqual({ model: 'fin' });
  expect(await profile({ workspaceId: 'plain', pageId: 'p1' })).toBeNull();
  expect(await profile({ workspaceId: 'broken' })).toBeNull();
  expect(await profile({})).toBeNull();
});

test('AI calls inside a profile use its model and instructions', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-profile-'));
  roots.push(root);
  const bodies: { model: string; messages: { content: string }[] }[] = [];
  const ai = createAiService(root, {
    fetchImpl: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok' } }] })
      );
    },
  });
  await ai.save({
    ...(await ai.settings()),
    enabled: true,
    model: 'main',
    apiKey: 'k',
  });
  const request = { instruction: '整理', context: '筆記' };
  await ai.generate(request);
  await withAiProfile({ model: 'fin', instructions: '只談理財' }, () =>
    ai.generate(request)
  );
  await withAiProfile({ instructions: '用英文' }, () =>
    ai.complete({ messages: [{ role: 'user', content: 'hi' }] })
  );
  expect(bodies.map((body) => body.model)).toEqual(['main', 'fin', 'main']);
  expect(bodies[0].messages[0].content).not.toContain('此工作區');
  expect(bodies[1].messages[0].content).toMatch(/此工作區的指示：\n只談理財$/);
  expect(bodies[2].messages[0].content).toContain('用英文');
});
