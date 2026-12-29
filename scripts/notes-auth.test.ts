import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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
    encrypted = true,
    authorization,
  }: {
    method?: string;
    body?: unknown;
    cookie?: string;
    address?: string;
    accept?: string;
    encrypted?: boolean;
    authorization?: string;
  } = {}
) {
  const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
    url,
    method,
    headers: { cookie, accept, host: 'notes.test', authorization },
    socket: { remoteAddress: address, encrypted },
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
  // The login page keeps each app's home-screen manifest.
  expect(page.text).toContain('href="/app.webmanifest"');
  expect((await call(auth, '/diary', { accept: 'text/html' })).text).toContain(
    'href="/diary.webmanifest"'
  );
  expect((await call(auth, '/notes', { accept: 'text/html' })).text).toContain(
    'href="/manifest.webmanifest"'
  );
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

test('App 鎖定 signs a device out after idle time, also across a restart; use keeps it open', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const auth = createNotesAuth(file);
    const set = await call(auth, '/api/auth/password', {
      method: 'POST',
      body: { next: 'correct horse' },
    });
    const pages = () =>
      call(auth, '/api/workspace/pages', { cookie: set.cookie });
    // Off without Face ID; turning it on needs a signed-in device.
    expect((await call(auth, '/api/auth/status')).text).toContain(
      '"lockMinutes":0'
    );
    expect(
      (
        await call(auth, '/api/auth/lock', {
          method: 'POST',
          body: { minutes: 1 },
        })
      ).status
    ).toBe(401);
    const bad = await call(auth, '/api/auth/lock', {
      method: 'POST',
      body: { minutes: 3 },
      cookie: set.cookie,
    });
    expect(bad.status).toBe(400);
    // 30 minutes and an hour are allowed too.
    for (const minutes of [30, 60])
      expect(
        (
          await call(auth, '/api/auth/lock', {
            method: 'POST',
            body: { minutes },
            cookie: set.cookie,
          })
        ).status
      ).toBe(200);
    const on = await call(auth, '/api/auth/lock', {
      method: 'POST',
      body: { minutes: 1 },
      cookie: set.cookie,
    });
    expect(on.status).toBe(200);
    // Each use (the app's status check included) restarts the clock.
    vi.advanceTimersByTime(50_000);
    expect((await pages()).passed).toBe(true);
    vi.advanceTimersByTime(50_000);
    expect(
      (await call(auth, '/api/auth/status', { cookie: set.cookie })).text
    ).toContain('"signedIn":true');
    vi.advanceTimersByTime(61_000);
    const locked = await pages();
    expect([locked.passed, locked.status]).toEqual([false, 401]);
    // The session is gone for good, and this machine is never locked.
    expect((await pages()).passed).toBe(false);
    expect((await call(auth, '/api/x', { address: '127.0.0.1' })).passed).toBe(
      true
    );
    // A restart keeps when sessions were used: recent ones stay open, idle ones lock.
    const login = await call(auth, '/api/auth/login', {
      method: 'POST',
      body: { password: 'correct horse' },
    });
    expect((await call(auth, '/api/x', { cookie: login.cookie })).passed).toBe(
      true
    );
    vi.advanceTimersByTime(30_000);
    expect(
      (await call(createNotesAuth(file), '/api/x', { cookie: login.cookie }))
        .passed
    ).toBe(true);
    vi.advanceTimersByTime(90_000);
    expect(
      (await call(createNotesAuth(file), '/api/x', { cookie: login.cookie }))
        .passed
    ).toBe(false);
  } finally {
    vi.useRealTimers();
  }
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

test('Face ID (a passkey) signs in without the password; forged, replayed or foreign answers do not', async () => {
  const auth = createNotesAuth(file);
  const set = await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  const device = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const stranger = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const b64 = (data: Buffer) => data.toString('base64url');
  const sha = (data: Buffer | string) =>
    createHash('sha256').update(data).digest();
  // rpId hash, flags: user present + verified (Face ID), sign counter 0 (iCloud passkeys).
  const authData = Buffer.concat([
    sha('notes.test'),
    Buffer.from([0x05]),
    Buffer.alloc(4),
  ]);
  const clientData = (
    type: string,
    challenge: string,
    origin = 'https://notes.test'
  ) => Buffer.from(JSON.stringify({ type, challenge, origin }));
  const options = async (purpose: string, cookie?: string) =>
    call(auth, '/api/auth/passkey/options', {
      method: 'POST',
      cookie,
      body: { purpose },
    });

  // Only a signed-in device may add one.
  expect((await options('register')).status).toBe(401);
  const { challenge } = JSON.parse(
    (await options('register', set.cookie)).text
  );
  const added = await call(auth, '/api/auth/passkey/register', {
    method: 'POST',
    cookie: set.cookie,
    body: {
      id: 'phone-key',
      publicKey: b64(device.publicKey.export({ type: 'spki', format: 'der' })),
      algorithm: -7,
      clientDataJSON: b64(clientData('webauthn.create', challenge)),
      authenticatorData: b64(authData),
    },
  });
  expect(added.status).toBe(200);
  expect((await call(auth, '/api/auth/status')).text).toContain('"passkeys":1');

  const login = async ({
    key = device.privateKey,
    origin = 'https://notes.test',
    reuse = '',
  } = {}) => {
    const fresh = JSON.parse((await options('login')).text).challenge;
    const data = clientData('webauthn.get', reuse || fresh, origin);
    return call(auth, '/api/auth/passkey/login', {
      method: 'POST',
      body: {
        id: 'phone-key',
        clientDataJSON: b64(data),
        authenticatorData: b64(authData),
        signature: b64(
          sign('sha256', Buffer.concat([authData, sha(data)]), key)
        ),
      },
    });
  };
  const ok = await login();
  expect(ok.status).toBe(200);
  expect((await call(auth, '/api/x', { cookie: ok.cookie })).passed).toBe(true);
  expect((await login({ key: stranger.privateKey })).status).toBe(401);
  expect((await login({ origin: 'https://evil.test' })).status).toBe(401);
  // A challenge works once: the one spent on adding the key is refused.
  expect((await login({ reuse: challenge })).status).toBe(401);

  // Plain HTTP (the ZeroTier IP address) cannot use passkeys.
  const plain = await call(auth, '/api/auth/passkey/options', {
    method: 'POST',
    body: { purpose: 'login' },
    encrypted: false,
  });
  expect(plain.status).toBe(400);

  await call(auth, '/api/auth/passkey/remove', {
    method: 'POST',
    cookie: set.cookie,
  });
  expect((await call(auth, '/api/auth/status')).text).toContain('"passkeys":0');
});

test('a Shortcut token adds to 快速記錄 and opens nothing else', async () => {
  const auth = createNotesAuth(file);
  const set = await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  expect(
    (await call(auth, '/api/auth/token/create', { method: 'POST', body: {} }))
      .status
  ).toBe(401);
  const made = JSON.parse(
    (
      await call(auth, '/api/auth/token/create', {
        method: 'POST',
        cookie: set.cookie,
        body: { name: 'iPhone 捷徑' },
      })
    ).text
  );
  expect(made.token).toMatch(/^nt_/);
  const withToken = (url: string, method = 'POST', token = made.token) =>
    call(auth, url, { method, authorization: `Bearer ${token}` });
  expect((await withToken('/api/workspace/inbox')).passed).toBe(true);
  expect((await withToken('/api/cms/inbox')).passed).toBe(true);
  // Not reading pages, not the finance data, not other methods.
  expect((await withToken('/api/workspace/pages', 'GET')).status).toBe(403);
  expect((await withToken('/api/finance/ledger', 'GET')).status).toBe(403);
  expect((await withToken('/api/workspace/inbox', 'GET')).status).toBe(403);
  expect(
    (await withToken('/api/workspace/inbox', 'POST', 'nt_wrong')).status
  ).toBe(401);
  // Only names are listed, never the token.
  const status = (await call(auth, '/api/auth/status', { cookie: set.cookie }))
    .text;
  expect(status).toContain('iPhone 捷徑');
  expect(status).not.toContain(made.token);
  expect(await readFile(file, 'utf8')).not.toContain(made.token);
  await call(auth, '/api/auth/token/revoke', {
    method: 'POST',
    cookie: set.cookie,
    body: { id: made.id },
  });
  expect((await withToken('/api/workspace/inbox')).status).toBe(401);
});

test('public PWA manifest and icons remain accessible before sign-in', async () => {
  const auth = createNotesAuth(file);
  await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  for (const asset of [
    '/manifest.webmanifest',
    '/apple-touch-icon.png',
    '/icon.svg',
    '/icon-192.png',
    '/icon-512.png',
    '/icon-maskable-512.png',
    '/splash-iphone-light.png',
  ]) {
    const res = await call(auth, asset, { method: 'GET' });
    expect(res.passed).toBe(true);
  }
  const login = await call(auth, '/login', { method: 'GET' });
  expect(login.status).toBe(200);
  expect(login.text).toContain('rel="manifest" href="/manifest.webmanifest"');
  expect(login.text).toContain('rel="apple-touch-icon"');
  expect(login.text).toContain(
    'name="apple-mobile-web-app-capable" content="yes"'
  );
  expect(login.text).toContain(
    'name="apple-mobile-web-app-title" content="筆記"'
  );
});

test('sign-ins at the same moment leave auth.json readable', async () => {
  const auth = createNotesAuth(file);
  await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  const logins = await Promise.all(
    Array.from({ length: 12 }, () =>
      call(auth, '/api/auth/login', {
        method: 'POST',
        body: { password: 'correct horse' },
      })
    )
  );
  expect(logins.every((login) => login.status === 200)).toBe(true);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  expect(saved.sessions.length).toBeGreaterThan(0);
  // A fresh server reading the file still lets a signed-in phone through.
  const restarted = createNotesAuth(file);
  expect(
    (
      await call(restarted, '/api/workspace/pages', {
        cookie: logins.at(-1)?.cookie,
      })
    ).status
  ).not.toBe(500);
});

test('the iPhone app key signs in like the password, until removed; wrong keys count as failures', async () => {
  const auth = createNotesAuth(file);
  const set = await call(auth, '/api/auth/password', {
    method: 'POST',
    body: { next: 'correct horse' },
  });
  // Only a signed-in device can make a key.
  expect(
    (await call(auth, '/api/auth/app-key/create', { method: 'POST', body: {} }))
      .status
  ).toBe(401);
  const created = await call(auth, '/api/auth/app-key/create', {
    method: 'POST',
    body: {},
    cookie: set.cookie,
  });
  const { key } = JSON.parse(created.text);
  expect(key).toMatch(/^na_/);
  expect(await readFile(file, 'utf8')).not.toContain(key);

  const login = await call(auth, '/api/auth/app-key/login', {
    method: 'POST',
    body: { key },
  });
  expect(login.status).toBe(200);
  expect(
    (await call(auth, '/api/workspace/pages', { cookie: login.cookie })).passed
  ).toBe(true);

  for (let i = 0; i < 5; i++)
    expect(
      (
        await call(auth, '/api/auth/app-key/login', {
          method: 'POST',
          body: { key: `${key}x` },
        })
      ).status
    ).toBe(401);
  // Locked out after five wrong keys, even with the right one.
  expect(
    (
      await call(auth, '/api/auth/app-key/login', {
        method: 'POST',
        body: { key },
      })
    ).status
  ).toBe(429);

  await call(auth, '/api/auth/app-key/remove', {
    method: 'POST',
    body: {},
    cookie: set.cookie,
  });
  expect(
    (
      await call(auth, '/api/auth/app-key/login', {
        method: 'POST',
        body: { key },
        address: '10.147.20.51',
      })
    ).status
  ).toBe(401);
  expect(
    JSON.parse(
      (await call(auth, '/api/auth/status', { cookie: set.cookie })).text
    ).appKeys
  ).toBe(0);
});
