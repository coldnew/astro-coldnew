import { randomUUID } from 'node:crypto';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { expect, onTestFinished, test, vi } from 'vitest';
import {
  JSON_TYPE,
  NOT_FOUND,
  PASSED_ON,
  scrub,
  startApi,
} from './route-harness';

// Characterization of the live routes (`events`, `presence`,
// `presence/events`): matching, status codes, headers, server-sent event
// framing and error format as seen on the wire, so the routes can move
// without changing behavior. Only events sent in reply to a request are
// awaited; file-change delivery (watcher timing) is covered by
// workspace-events.test.ts and the 25 s ping is not waited for.

const page = (id: string, title: string, extra = '') =>
  `---\nid: ${id}\ntitle: ${title}\n${extra}---\nPRIVATE ${title}\n`;
const setup = () =>
  startApi({
    files: {
      'alpha.mdx': page('alpha', '甲'),
      'beta.mdx': page('beta', '乙'),
      'gone.mdx': page('gone', '丙', 'deletedAt: 2026-11-01T00:00:00.000Z\n'),
    },
  });
type Fixture = Awaited<ReturnType<typeof setup>>;

/** Opens a streamed GET and collects its bytes until closed. */
async function open(f: Fixture, route: string) {
  const [host, port] = f.host.split(':');
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const outgoing = httpRequest(
      { host, port: Number(port), method: 'GET', path: route, agent: false },
      resolve
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
  let text = '';
  let ended = false;
  const waiters: (() => void)[] = [];
  const wake = () => {
    for (const waiter of waiters.splice(0)) waiter();
  };
  response.setEncoding('utf8');
  response.on('data', (chunk: string) => {
    text += chunk;
    wake();
  });
  response.on('end', () => {
    ended = true;
    wake();
  });
  const close = () => response.destroy();
  onTestFinished(close);
  const { date: _date, ...headers } = response.headers;
  return {
    status: response.statusCode,
    headers,
    text: () => text,
    ended: () => ended,
    close,
    /** Resolves once the collected text satisfies `check`. */
    until: async (check: (text: string) => boolean) => {
      while (!check(text)) {
        if (ended) throw new Error(`Stream ended: ${text}`);
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
      return text;
    },
  };
}
const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store',
  connection: 'keep-alive',
  'x-accel-buffering': 'no',
  'transfer-encoding': 'chunked',
};
const heartbeat = (pageId: string, extra: Record<string, unknown> = {}) => ({
  sessionId: '11111111-1111-4111-8111-111111111111',
  pageId,
  state: 'editing',
  sequence: 1,
  ...extra,
});

test('GET events opens a stream that greets with its id', async () => {
  const f = await setup();
  const stream = await open(f, '/api/cms/events');
  expect(stream.status).toBe(200);
  expect(stream.headers).toEqual(SSE_HEADERS);
  const greeting = await stream.until((text) => text.endsWith('\n\n'));
  expect(scrub(greeting)).toBe(
    'retry: 3000\n\nevent: hello\ndata: {"streamId":"<uuid>"}\n\n'
  );
  const alias = await open(f, '/api/workspace/events');
  expect(alias.status).toBe(200);
  await alias.until((text) => text.includes('event: hello'));
});

test('presence heartbeats travel on the tab event stream for its page', async () => {
  const f = await setup();
  const stream = await open(f, '/api/cms/events');
  const streamId = JSON.parse(
    /data: (.*)\n\n$/.exec(
      await stream.until((text) => text.endsWith('\n\n'))
    )?.[1] ?? '{}'
  ).streamId;
  const beat = await f.call(
    'POST',
    '/api/cms/presence',
    JSON.stringify({ ...heartbeat('alpha'), streamId })
  );
  expect(beat.status).toBe(200);
  expect(beat.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(beat.body)).toMatchInlineSnapshot(`
    {
      "accepted": true,
    }
  `);
  // Subscribing answers the current list at once, without page content.
  const first = await stream.until((text) =>
    text.includes('event: presence\n')
  );
  expect(first.slice(first.indexOf('event: presence'))).toMatchInlineSnapshot(`
    "event: presence
    data: {"pageId":"alpha","sessions":[{"sessionId":"11111111-1111-4111-8111-111111111111","state":"editing"}]}

    "
  `);
  expect(first).not.toContain('PRIVATE');
  // Another page moves the subscription; closing ends it.
  await f.post('/api/workspace/presence', {
    ...heartbeat('beta'),
    sequence: 2,
    streamId,
  });
  await stream.until((text) => text.includes('"pageId":"beta"'));
  const before = stream.text().length;
  await f.post('/api/cms/presence', {
    ...heartbeat('beta', { state: 'closed', sequence: 3 }),
    streamId,
  });
  // A heartbeat for alpha from another session no longer reaches this tab.
  await f.post('/api/cms/presence', {
    ...heartbeat('alpha', {
      sessionId: '22222222-2222-4222-8222-222222222222',
    }),
  });
  const marker = await open(f, '/api/cms/presence/events?pageId=alpha');
  await marker.until((text) => text.includes('22222222'));
  expect(stream.text().slice(before)).not.toContain('"pageId":"alpha"');
  // Unknown or closed streams are ignored; the heartbeat still counts.
  stream.close();
  expect(
    (
      await f.post('/api/cms/presence', {
        ...heartbeat('alpha', { sequence: 4 }),
        streamId,
      })
    ).status
  ).toBe(200);
  expect(
    (
      await f.post('/api/cms/presence', {
        ...heartbeat('alpha', { sequence: 5 }),
        streamId: randomUUID(),
      })
    ).status
  ).toBe(200);
});

test('presence heartbeats reject unknown pages and bad bodies', async () => {
  const f = await setup();
  expect({
    unknown: await f.post('/api/cms/presence', heartbeat('nope')),
    trashed: await f.post('/api/cms/presence', heartbeat('gone')),
    'bad state': await f.post(
      '/api/cms/presence',
      heartbeat('alpha', { state: 'dancing' })
    ),
    '{}': await f.post('/api/cms/presence', {}),
    null: await f.post('/api/cms/presence', 'null'),
    broken: await f.post('/api/cms/presence', '{not json'),
    empty: await f.post('/api/cms/presence'),
  }).toMatchInlineSnapshot(`
    {
      "bad state": {
        "json": {
          "error": "無效的同頁狀態要求。",
        },
        "status": 400,
      },
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "null": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
      "trashed": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
      "unknown": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
      "{}": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
    }
  `);
});

test('GET presence/events streams one page and refuses unknown pages', async () => {
  const f = await setup();
  const stream = await open(f, '/api/cms/presence/events?pageId=alpha');
  expect(stream.status).toBe(200);
  expect(stream.headers).toEqual(SSE_HEADERS);
  expect(
    await stream.until((text) => text.includes('event: presence'))
  ).toMatchInlineSnapshot(`
    "retry: 3000

    event: presence
    data: {"pageId":"alpha","sessions":[]}

    "
  `);
  await f.post('/api/cms/presence', heartbeat('alpha'));
  await stream.until((text) => text.includes('"sessionId"'));
  expect(stream.text()).not.toContain('PRIVATE');
  expect({
    unknown: await f.get('/api/workspace/presence/events?pageId=nope'),
    trashed: await f.get('/api/cms/presence/events?pageId=gone'),
    'no page': await f.get('/api/cms/presence/events'),
  }).toMatchInlineSnapshot(`
    {
      "no page": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
      "trashed": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
      "unknown": {
        "json": {
          "error": "找不到這篇筆記。",
        },
        "status": 404,
      },
    }
  `);
});

test('both streams send a comment ping every 25 seconds', async () => {
  const f = await setup();
  // Only intervals are faked, so sockets and timeouts run normally.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const events = await open(f, '/api/cms/events');
  const presence = await open(f, '/api/cms/presence/events?pageId=alpha');
  await events.until((text) => text.includes('event: hello'));
  await presence.until((text) => text.includes('event: presence'));
  const before = [events.text().length, presence.text().length];
  vi.advanceTimersByTime(24999);
  vi.advanceTimersByTime(1);
  expect(
    (await events.until((text) => text.length > before[0])).slice(before[0])
  ).toBe(': ping\n\n');
  expect(
    (await presence.until((text) => text.length > before[1])).slice(before[1])
  ).toBe(': ping\n\n');
});

test('closing the API ends every open stream', async () => {
  const f = await setup();
  const events = await open(f, '/api/cms/events');
  const presence = await open(f, '/api/cms/presence/events?pageId=alpha');
  await events.until((text) => text.includes('event: hello'));
  await presence.until((text) => text.includes('event: presence'));
  f.api.closeEvents();
  await events.until(() => events.ended());
  await presence.until(() => presence.ended());
});

test('live routes match only their method and exact path and refuse cross-origin writes', async () => {
  const f = await setup();
  expect(await f.wire('POST', '/api/cms/events', '{}')).toEqual(NOT_FOUND);
  expect(await f.wire('GET', '/api/cms/events/x')).toEqual(NOT_FOUND);
  expect(await f.wire('GET', '/api/cms/presence')).toEqual(NOT_FOUND);
  expect(await f.wire('PUT', '/api/cms/presence', '{}')).toEqual(NOT_FOUND);
  expect(
    await f.wire('POST', '/api/cms/presence/events?pageId=alpha', '{}')
  ).toEqual(NOT_FOUND);
  expect(
    await f.wire(
      'POST',
      '/api/cms/presence',
      JSON.stringify(heartbeat('alpha')),
      {
        Origin: 'https://evil.example',
      }
    )
  ).toEqual({
    status: 403,
    type: JSON_TYPE,
    body: '{"error":"Cross-origin writes are not allowed"}',
  });
  expect(await f.wire('GET', '/api/events')).toEqual(PASSED_ON);
});
