import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createNotesAuth } from './notes-auth.mjs';

let dir: string;
let file: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'notes-auth-'));
  file = path.join(dir, 'auth.json');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const PHONE = '10.147.20.50';

/** Runs one request through the gate; `passed` is true when it reached the app. */
async function call(
  auth: ReturnType<typeof createNotesAuth>,
  url: string,
  {
    method = 'GET',
    body,
    cookie,
    address = PHONE,
    accept = '*/*',
  }: {
    method?: string;
    body?: unknown;
    cookie?: string;
    address?: string;
    accept?: string;
  } = {}
) {
  const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
    url,
    method,
    headers: { cookie, accept },
    socket: { remoteAddress: address, encrypted: true },
  });
  const out = { status: 200, headers: {} as Record<string, string>, text: '' };
  const res = {
    headersSent: false,
    writeHead(status: number, headers: Record<string, string> = {}) {
      out.status = status;
      out.headers = headers;
      return res;
    },
    end(text = '') {
      out.text = String(text);
    },
  };
  const passed = await auth.gate(req as never, res as never);
  const setCookie = out.headers['Set-Cookie'] ?? '';
  return { ...out, passed, cookie: setCookie.split(';')[0] };
}

test('no password: everything passes, as before', async () => {
  const auth = createNotesAuth(file);
  expect((await call(auth, '/api/workspace/pages')).passed).toBe(true);
  expect((await call(auth, '/api/auth/status')).text).toContain(
    '"enabled":false'
  );
});

test('a password locks other devices out until they sign in; this machine stays open', async () => {
  const auth = createNotesAuth(file);
  const set = await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  expect(set.status).toBe(200);
  expect(set.headers['Set-Cookie']).toMatch(
    /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/
  );
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect(await readFile(file, 'utf8')).not.toContain('correct horse');

  const api = await call(auth, '/api/workspace/pages');
  expect([api.passed, api.status, api.text]).toEqual([
    false,
    401,
    '{"error":"需要登入","code":"AUTH"}',
  ]);
  const page = await call(auth, '/app', { accept: 'text/html' });
  expect([
    page.status,
    page.text.includes('autocomplete="current-password"'),
  ]).toEqual([401, true]);
  expect(
    (await call(auth, '/api/workspace/pages', { address: '127.0.0.1' })).passed
  ).toBe(true);
  expect(
    (await call(auth, '/api/workspace/pages', { cookie: set.cookie })).passed
  ).toBe(true);

  const wrong = await call(auth, '/api/auth/login', {
    method: 'POST',
    body: { password: 'nope' },
  });
  expect([wrong.status, wrong.cookie]).toEqual([401, '']);
  const login = await call(auth, '/api/auth/login', {
    method: 'POST',
    body: { password: 'correct horse' },
  });
  expect(login.status).toBe(200);
  expect(
    (await call(auth, '/api/workspace/pages', { cookie: login.cookie })).passed
  ).toBe(true);
  // A fresh process reads the same sessions from the file.
  expect(
    (await call(createNotesAuth(file), '/api/x', { cookie: login.cookie }))
      .passed
  ).toBe(true);
});

test('five wrong passwords lock that address for a while, even with the right one', async () => {
  const auth = createNotesAuth(file);
  await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  for (let i = 0; i < 5; i++)
    await call(auth, '/api/auth/login', {
      method: 'POST',
      body: { password: `bad ${i}` },
    });
  const right = await call(auth, '/api/auth/login', {
    method: 'POST',
    body: { password: 'correct horse' },
  });
  expect(right.status).toBe(429);
  const other = await call(auth, '/api/auth/login', {
    method: 'POST',
    body: { password: 'correct horse' },
    address: '10.147.20.51',
  });
  expect(other.status).toBe(200);
});

test('changing the password needs the current one and signs out every other device', async () => {
  const auth = createNotesAuth(file);
  const first = await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  const phone = await call(auth, '/api/auth/login', {
    method: 'POST',
    body: { password: 'correct horse' },
  });
  // Not signed in: refused before the current password is even checked.
  expect(
    (
      await call(auth, '/api/auth/password', {
        method: 'POST',
        body: { current: 'correct horse', next: 'x'.repeat(9) },
      })
    ).status
  ).toBe(401);
  const wrong = await call(auth, '/api/auth/password', {
    method: 'POST',
    cookie: first.cookie,
    body: { current: 'nope', next: 'battery staple' },
  });
  expect(wrong.status).toBe(403);
  const short = await call(auth, '/api/auth/password', {
    method: 'POST',
    cookie: first.cookie,
    body: { current: 'correct horse', next: 'short' },
  });
  expect(short.status).toBe(400);
  const changed = await call(auth, '/api/auth/password', {
    method: 'POST',
    cookie: first.cookie,
    body: { current: 'correct horse', next: 'battery staple' },
  });
  expect(changed.status).toBe(200);
  expect((await call(auth, '/api/x', { cookie: phone.cookie })).passed).toBe(
    false
  );
  expect((await call(auth, '/api/x', { cookie: first.cookie })).passed).toBe(
    false
  );
  expect((await call(auth, '/api/x', { cookie: changed.cookie })).passed).toBe(
    true
  );

  const out = await call(auth, '/api/auth/logout', {
    method: 'POST',
    cookie: changed.cookie,
  });
  expect(out.headers['Set-Cookie']).toContain('Max-Age=0');
  expect((await call(auth, '/api/x', { cookie: changed.cookie })).passed).toBe(
    false
  );
});

test('a damaged auth file keeps the server closed instead of open', async () => {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(file, '{ broken');
  await expect(call(createNotesAuth(file), '/api/x')).rejects.toThrow();
});
