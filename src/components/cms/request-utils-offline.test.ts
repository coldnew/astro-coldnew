import { afterEach, expect, test, vi } from 'vitest';

vi.mock('./offline-api', async (actual) => ({
  ...(await actual<typeof import('./offline-api')>()),
  readOffline: vi.fn(async () => ({ posts: ['from mirror'] })),
  rememberWorkspaces: vi.fn(),
}));
const { fetchJson } = await import('./request-utils');
const { isServingOffline, setServingOffline } = await import('./offline-api');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setServingOffline(false);
});

/** A server that replies after `head` ms and finishes the body after `body` ms more. */
function server(head: number, body: number, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise((resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          );
          setTimeout(
            () =>
              resolve({
                ok: status < 400,
                status,
                json: () =>
                  new Promise((done) =>
                    setTimeout(
                      () => done({ posts: ['from server'], error: 'conflict' }),
                      body
                    )
                  ),
              }),
            head
          );
        })
    )
  );
}

test('a slow download that started answering is kept, not replaced by the mirror', async () => {
  vi.useFakeTimers();
  server(1000, 7000);
  const read = fetchJson('/api/workspace/pages?markdown=0');
  await vi.advanceTimersByTimeAsync(9000);
  expect(await read).toEqual({ posts: ['from server'], error: 'conflict' });
  expect(isServingOffline()).toBe(false);
});

test('a server that never answers falls back to the mirror after 5 s', async () => {
  vi.useFakeTimers();
  server(60000, 0);
  const read = fetchJson('/api/workspace/pages?markdown=0');
  await vi.advanceTimersByTimeAsync(5000);
  expect(await read).toEqual({ posts: ['from mirror'] });
  expect(isServingOffline()).toBe(true);
});

test('an HTTP error is the server’s answer and never falls back', async () => {
  vi.useFakeTimers();
  server(10, 10, 409);
  const read = fetchJson('/api/workspace/page?id=1').catch((error) => error);
  await vi.advanceTimersByTimeAsync(100);
  expect(String(await read)).toContain('409: conflict');
  expect(isServingOffline()).toBe(false);
});
