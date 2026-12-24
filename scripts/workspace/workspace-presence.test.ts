import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';
import { createWorkspacePresence } from './workspace-presence.mjs';

afterEach(() => vi.useRealTimers());

test('presence scopes events, rejects stale page changes and expires sessions', () => {
  vi.useFakeTimers();
  const presence = createWorkspacePresence({ ttlMs: 1000, sweepMs: 100 });
  try {
    const first: unknown[] = [];
    const other: unknown[] = [];
    const stop = presence.subscribe('first', (event) => first.push(event));
    presence.subscribe('other', (event) => other.push(event));
    const sessionId = randomUUID();
    const input = { sessionId, pageId: 'first', state: 'viewing', sequence: 1 };
    expect(presence.heartbeat(input)).toEqual({ accepted: true });
    expect(first.at(-1)).toEqual({
      pageId: 'first',
      sessions: [{ sessionId, state: 'viewing' }],
    });
    expect(other).toHaveLength(1);
    presence.heartbeat({ ...input, state: 'editing', sequence: 2 });
    expect(first.at(-1)).toEqual({
      pageId: 'first',
      sessions: [{ sessionId, state: 'editing' }],
    });
    presence.heartbeat({ ...input, pageId: 'other', sequence: 3 });
    expect(first.at(-1)).toEqual({ pageId: 'first', sessions: [] });
    expect(presence.heartbeat(input)).toEqual({ accepted: false });
    vi.advanceTimersByTime(900);
    presence.heartbeat({ ...input, pageId: 'other', sequence: 3 });
    vi.advanceTimersByTime(900);
    expect((other.at(-1) as { sessions: unknown[] }).sessions).toHaveLength(1);
    vi.advanceTimersByTime(100);
    expect(other.at(-1)).toEqual({ pageId: 'other', sessions: [] });
    presence.heartbeat({ ...input, sequence: 4 });
    presence.heartbeat({ ...input, state: 'closed', sequence: 5 });
    expect(first.at(-1)).toEqual({ pageId: 'first', sessions: [] });
    expect(presence.heartbeat({ ...input, sequence: 4 })).toEqual({
      accepted: false,
    });
    stop();
    const count = first.length;
    presence.heartbeat({ ...input, sequence: 4 });
    expect(first).toHaveLength(count);
  } finally {
    presence.close();
  }
});

test('presence accepts only bounded metadata and closes its timer', () => {
  vi.useFakeTimers();
  const presence = createWorkspacePresence({ capacity: 1 });
  const input = {
    sessionId: randomUUID(),
    pageId: 'stable',
    state: 'editing',
    sequence: 1,
  };
  try {
    for (const invalid of [
      { ...input, markdown: 'private text' },
      { ...input, sequence: -1 },
      { ...input, state: 'unknown' },
      { ...input, sessionId: 'invalid' },
    ])
      expect(() => presence.heartbeat(invalid)).toThrow();
    expect(() =>
      presence.subscribe('stable', () => {
        throw new Error('Disconnected');
      })
    ).toThrow('Disconnected');
    const unsubscribe = presence.subscribe('stable', () => {});
    expect(() => presence.subscribe('stable', () => {})).toThrow(/上限/);
    unsubscribe();
    unsubscribe();
    presence.subscribe('stable', () => {})();
    presence.heartbeat(input);
    expect(() =>
      presence.heartbeat({ ...input, sessionId: randomUUID() })
    ).toThrow(/上限/);
  } finally {
    presence.close();
  }
  expect(vi.getTimerCount()).toBe(0);
  expect(() => presence.heartbeat(input)).toThrow(/關閉/);
});

test('HTTP heartbeat streams metadata for a known note and rejects cross-origin writes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'presence-api-'));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
  });
  const page = await api.store.save({
    frontmatter: { title: 'Presence', workspaceId: 'personal' },
    markdown: 'PRIVATE_BODY',
  });
  const server = createServer((req, res) => {
    void api.handle(req, res, () => res.writeHead(404).end());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const origin = `http://127.0.0.1:${address.port}`;
  const controller = new AbortController();
  try {
    const stream = await fetch(
      `${origin}/api/workspace/presence/events?pageId=${page.id}`,
      { signal: controller.signal }
    );
    const reader = stream.body?.getReader();
    if (!reader) throw new Error('Missing stream');
    const readEvent = async () => {
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) throw new Error('Stream ended');
        buffer += new TextDecoder().decode(value);
        const match = /event: presence\ndata: ([^\n]+)\n\n/.exec(buffer);
        if (match) return JSON.parse(match[1]);
      }
    };
    expect(await readEvent()).toEqual({ pageId: page.id, sessions: [] });
    const heartbeat = {
      sessionId: randomUUID(),
      pageId: page.id,
      state: 'editing',
      sequence: 1,
    };
    const post = (body: unknown, originHeader = origin) =>
      fetch(`${origin}/api/workspace/presence`, {
        method: 'POST',
        headers: { Origin: originHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await post(heartbeat, 'https://other.invalid')).status).toBe(403);
    expect((await post({ ...heartbeat, pageId: 'missing' })).status).toBe(404);
    expect((await post(heartbeat)).status).toBe(200);
    const event = await readEvent();
    expect(event).toEqual({
      pageId: page.id,
      sessions: [{ sessionId: heartbeat.sessionId, state: 'editing' }],
    });
    expect(JSON.stringify(event)).not.toContain('PRIVATE_BODY');
    await reader.cancel();
  } finally {
    controller.abort();
    await api.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(root, { recursive: true, force: true });
  }
}, 10000);

test('the AI state is server-only, shown while an answer writes and cleared after', () => {
  vi.useFakeTimers();
  const presence = createWorkspacePresence({ ttlMs: 1000, sweepMs: 100 });
  try {
    const events: { sessions: { state: string }[] }[] = [];
    presence.subscribe('page', (event) => events.push(event));
    // Browsers cannot claim it.
    expect(() =>
      presence.heartbeat({
        sessionId: randomUUID(),
        pageId: 'page',
        state: 'ai',
        sequence: 1,
      })
    ).toThrow();
    presence.aiWriting('turn', 'page');
    expect(events.at(-1)?.sessions).toEqual([
      { sessionId: 'ai:turn', state: 'ai' },
    ]);
    const count = events.length;
    presence.aiWriting('turn', 'page');
    expect(events).toHaveLength(count);
    presence.aiDone('turn');
    expect(events.at(-1)?.sessions).toEqual([]);
    // Without aiDone it still expires.
    presence.aiWriting('lost', 'page');
    vi.advanceTimersByTime(1200);
    expect(events.at(-1)?.sessions).toEqual([]);
  } finally {
    presence.close();
  }
});
