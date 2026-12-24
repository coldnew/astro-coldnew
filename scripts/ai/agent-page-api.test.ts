import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { startApi } from '../api/route-harness';
import { createAgentPageApi } from './agent-page-api.mjs';

test('Agent reads and saves a page through the HTTP API with a restorable checkpoint', async () => {
  const token = 'fixture-agent-token';
  const f = await startApi({
    files: {
      'draft.mdx': '---\nid: draft\ntitle: 草稿\n---\n原文。\n',
    },
    api: { agentApiToken: token },
  });
  const pages = createAgentPageApi({
    origin: async () => `http://${f.host}`,
    token,
  });
  const [listed] = await pages.list();
  expect(listed.id).toBe('draft');
  const original = await pages.read(listed.path);
  expect(original.markdown).toBe('原文。\n');

  const denied = await f.call(
    'POST',
    '/api/workspace/agent/save',
    JSON.stringify({ path: original.path, revision: original.revision })
  );
  expect(denied.status).toBe(403);

  const payload = {
    requestId: randomUUID(),
    path: original.path,
    revision: original.revision,
    frontmatter: {},
    markdown: 'API 新文。\n',
  };
  const { post, before } = await pages.saveWithCheckpoint(payload);
  expect(post.markdown).toBe('API 新文。\n');
  expect(before).toEqual(expect.any(String));
  const version = await f.raw(
    'GET',
    `/api/workspace/history/version?path=${encodeURIComponent(post.path)}&id=${before}`
  );
  expect(version.version.markdown).toBe('原文。\n');
  const replay = await pages.saveWithCheckpoint(payload);
  expect(replay.post.revision).toBe(post.revision);
  expect(replay.before).toBe(before);

  await expect(
    pages.saveWithCheckpoint({
      requestId: randomUUID(),
      path: original.path,
      revision: original.revision,
      frontmatter: {},
      markdown: '舊版本覆蓋。\n',
    })
  ).rejects.toMatchObject({ status: 409 });
  expect((await pages.read(original.path)).markdown).toBe('API 新文。\n');
});
