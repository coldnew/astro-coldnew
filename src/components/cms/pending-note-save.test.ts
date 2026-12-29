import { createHash } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { createNotePatch } from '../../lib/note-patch';
import { isServingOffline, setServingOffline } from './offline-api';
import {
  isPendingNoteSave,
  matchesPendingSave,
  type PendingNoteSave,
  retainDraftBeforeSave,
  sendPendingNoteSave,
} from './pending-note-save';

const pending: PendingNoteSave = {
  version: 2,
  requestId: 'bfc3b15e-1049-4069-967a-3f7abb26124f',
  page: 'p',
  documentId: 'p',
  form: { title: 'Title', workspaceId: 'personal' },
  input: {
    path: 'personal/title.mdx',
    revision: 'old',
    markdown: 'original',
    frontmatter: { title: 'Title' },
  },
};
const post = {
  id: 'p',
  path: 'personal/title.mdx',
  revision: 'a'.repeat(64),
  markdown: 'original',
  workspaceId: 'personal',
  frontmatter: { title: 'Title' },
  previewUrl: '/preview',
};
afterEach(() => {
  setServingOffline(false);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('pending requests are versioned and unsupported records are never accepted for replay', () => {
  expect(isPendingNoteSave(pending)).toBe(true);
  for (const value of [
    null,
    {},
    { ...pending, version: 1 },
    { ...pending, requestId: '../escape' },
    { ...pending, input: {} },
  ])
    expect(isPendingNoteSave(value)).toBe(false);
  expect(
    matchesPendingSave('original', structuredClone(pending.form), pending)
  ).toBe(true);
  expect(matchesPendingSave('newer', pending.form, pending)).toBe(false);
});
test('a hung local draft stops preparation with a bounded unsent outcome', async () => {
  vi.useFakeTimers();
  const result = expect(
    retainDraftBeforeSave(new Promise(() => {}), 50)
  ).rejects.toMatchObject({ status: -1 });
  await vi.advanceTimersByTimeAsync(51);
  await result;
  await retainDraftBeforeSave(Promise.resolve(), 50);
  expect(vi.getTimerCount()).toBe(0);
});
test('replays exactly the same immutable request and requires its own confirmation', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(JSON.stringify({ requestId: pending.requestId, post }))
  );
  vi.stubGlobal('fetch', fetch);
  await sendPendingNoteSave(pending);
  await sendPendingNoteSave(pending);
  expect(fetch.mock.calls[0][0]).toBe('/api/workspace/save');
  expect(fetch.mock.calls[0][1]?.body).toBe(fetch.mock.calls[1][1]?.body);
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
    requestId: pending.requestId,
    ...pending.input,
    confirm: 'digest-v1',
  });
  fetch.mockImplementation(
    async () => new Response(JSON.stringify({ requestId: 'different', post }))
  );
  await expect(sendPendingNoteSave(pending)).rejects.toThrow('識別碼');
});
test('a full-source acknowledgement must confirm the exact body and changed metadata', async () => {
  for (const altered of [
    { ...post, markdown: 'different body' },
    { ...post, frontmatter: { title: 'different title' } },
    { ...post, frontmatter: {} },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              requestId: pending.requestId,
              post: altered,
            })
          )
      )
    );
    await expect(sendPendingNoteSave(pending)).rejects.toThrow('草稿仍保留');
  }
});
test('metadata verification preserves explicit nulls and accepts confirmed field removal', async () => {
  const request = {
    ...pending,
    input: {
      ...pending.input,
      frontmatter: { title: 'Title', removed: null, preserved: null },
      preserveEmptyFields: ['preserved'],
    },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            requestId: pending.requestId,
            post: {
              ...post,
              frontmatter: {
                title: 'Title',
                preserved: null,
                unrelated: 'keep',
              },
            },
          })
        )
    )
  );
  await expect(sendPendingNoteSave(request)).resolves.toMatchObject({
    requestId: pending.requestId,
  });
});
test('timeouts are unknown outcomes, and replay keeps the request identity', async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_, options) =>
        new Promise((_, reject) =>
          options.signal.addEventListener('abort', () =>
            reject(new Error('aborted'))
          )
        )
    )
  );
  const result = expect(sendPendingNoteSave(pending, 30)).rejects.toMatchObject(
    {
      message: expect.stringContaining('伺服器可能已寫入'),
      retryable: true,
    }
  );
  await vi.advanceTimersByTimeAsync(31);
  await result;
  expect(pending.requestId).toBe('bfc3b15e-1049-4069-967a-3f7abb26124f');
});
test('HTTP conflicts and malformed success responses retain actionable errors', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'Changed elsewhere' }), {
          status: 409,
        })
    )
  );
  await expect(sendPendingNoteSave(pending)).rejects.toMatchObject({
    status: 409,
    retryable: false,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            requestId: pending.requestId,
            post: { ...post, revision: '' },
          })
        )
    )
  );
  await expect(sendPendingNoteSave(pending)).rejects.toThrow('有效的儲存確認');
});

test('only transport failures and timeouts can resume automatically', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Network unavailable');
    })
  );
  // An unreachable server is offline: the calm notice, not an unconfirmed save.
  await expect(sendPendingNoteSave(pending)).rejects.toMatchObject({
    retryable: true,
    code: 'OFFLINE',
  });
  expect(isServingOffline()).toBe(true);
  setServingOffline(false);
  // The server still answers: the reply was lost, so the save stays unconfirmed.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/workspace/save') throw new TypeError('Load failed');
      return new Response('[]');
    })
  );
  await expect(sendPendingNoteSave(pending)).rejects.toMatchObject({
    retryable: true,
    code: undefined,
  });
  expect(isServingOffline()).toBe(false);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('not JSON'))
  );
  await expect(sendPendingNoteSave(pending)).rejects.toMatchObject({
    retryable: false,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () => new Response(JSON.stringify({ post, requestId: 'wrong' }))
    )
  );
  await expect(sendPendingNoteSave(pending)).rejects.toMatchObject({
    retryable: false,
  });
});

test('persists complete local recovery content while transmitting only an immutable incremental request', async () => {
  const before = 'Paragraph.\n\n'.repeat(100);
  const after = before.replace('Paragraph.', 'Local edit.');
  const revision = 'a'.repeat(64);
  const patch = createNotePatch('p', revision, before, after);
  expect(patch).toBeDefined();
  const request = {
    ...pending,
    input: { ...pending.input, revision, markdown: after, patch },
  };
  expect(isPendingNoteSave(request)).toBe(true);
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(
        JSON.stringify({
          requestId: pending.requestId,
          post: { ...post, markdown: after },
        })
      )
  );
  vi.stubGlobal('fetch', fetch);
  await sendPendingNoteSave(request);
  await sendPendingNoteSave(request);
  const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
  expect(body.markdown).toBeUndefined();
  expect(body.patch).toEqual(patch);
  expect(fetch.mock.calls[0][1]?.body).toBe(fetch.mock.calls[1][1]?.body);
  expect(request.input.markdown).toBe(after);
  fetch.mockImplementation(
    async () =>
      new Response(JSON.stringify({ requestId: pending.requestId, post }))
  );
  await expect(sendPendingNoteSave(request)).rejects.toThrow('確認正文');
  expect(request.input.markdown).toBe(after);
  expect(isPendingNoteSave({ ...request, documentId: 'different' })).toBe(
    false
  );
});

test('a compact receipt is accepted only when its hash matches the sent text', async () => {
  const { markdown, ...rest } = post;
  const digest = (text: string) =>
    createHash('sha256').update(text, 'utf8').digest('hex');
  const reply = (body: Record<string, unknown>) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ requestId: pending.requestId, ...body })
          )
      )
    );
  reply({ post: rest, markdownDigest: digest(markdown) });
  expect((await sendPendingNoteSave<typeof post>(pending)).post.markdown).toBe(
    'original'
  );
  // The server wrote something else, or the hash is forged or missing.
  for (const body of [
    { post: rest, markdownDigest: digest('rewritten by server') },
    { post: rest, markdownDigest: 'f'.repeat(64) },
    { post: rest },
  ]) {
    reply(body);
    await expect(sendPendingNoteSave(pending)).rejects.toThrow();
  }
});
