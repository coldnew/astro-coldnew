// @ts-check
import {
  createHash,
  createPublicKey,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  verify,
} from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { appPageHtml } from './api/asset-routes.mjs';

const scrypt =
  /** @type {(password: string, salt: Buffer, length: number) => Promise<Buffer>} */ (
    promisify(scryptCallback)
  );
const COOKIE = 'notes_session';
// Browsers cap cookie lifetime at 400 days; a sign-in lasts until then.
const COOKIE_AGE = 400 * 24 * 60 * 60;
const MAX_SESSIONS = 20;
const MIN_LENGTH = 8;
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60 * 1000;
/** App 鎖定 choices, in minutes (0 = off). */
const APP_LOCK_MINUTES = [0, 1, 5, 15, 30, 60];
/** Unset: 5 minutes once Face ID is set up, else off. */
const appLockMinutes = (/** @type {AuthState} */ state) =>
  state.lockMinutes ?? (state.passkeys?.length ? 5 : 0);

/**
 * A passkey (Face ID / Touch ID) a signed-in device added.
 * @typedef {{ id: string, publicKey: string, algorithm: number, rpId: string, counter: number, createdAt: string }} Passkey
 */
/**
 * A token for an iOS Shortcut: it may only add to 快速記錄 (the inbox).
 * @typedef {{ id: string, digest: string, name: string, createdAt: string }} CaptureToken
 */
/** @typedef {{ password?: string, sessions: string[], passkeys?: Passkey[], userId?: string, tokens?: CaptureToken[], appKeys?: string[], lockMinutes?: number, seen?: Record<string, number> }} AuthState */
/** @typedef {import('node:http').IncomingMessage} Request */
/** @typedef {import('node:http').ServerResponse} Response */

const digest = (/** @type {string} */ token) =>
  createHash('sha256').update(token).digest('hex');

async function hashPassword(/** @type {string} */ password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt:${salt.toString('base64')}:${key.toString('base64')}`;
}

async function passwordMatches(
  /** @type {string} */ password,
  /** @type {string} */ stored
) {
  const [, salt = '', key = ''] = stored.split(':');
  const expected = Buffer.from(key, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), 64);
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

const isLoopback = (/** @type {string | undefined} */ address = '') =>
  address === '::1' || /^(::ffff:)?127\./i.test(address);

function sessionToken(/** @type {Request} */ req) {
  for (const part of (req.headers.cookie ?? '').split(/;\s*/))
    if (part.startsWith(`${COOKIE}=`)) return part.slice(COOKIE.length + 1);
  return '';
}

async function readJson(/** @type {Request} */ req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 16384)
      throw Object.assign(new Error('too large'), { status: 413 });
  }
  try {
    const value = JSON.parse(text || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function send(
  /** @type {Response} */ res,
  /** @type {number} */ status,
  /** @type {unknown} */ body,
  /** @type {Record<string, string>} */ headers = {}
) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

const fromB64 = (/** @type {unknown} */ value) =>
  Buffer.from(typeof value === 'string' ? value : '', 'base64url');
const sha256 = (/** @type {Buffer | string} */ data) =>
  createHash('sha256').update(data).digest();
/** The only requests a capture token opens. */
const TOKEN_PATHS = new Set([
  '/api/cms/inbox',
  '/api/workspace/inbox',
  '/api/cms/inbox/file',
  '/api/workspace/inbox/file',
]);
const bearer = (/** @type {Request} */ req) =>
  /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';
const PASSKEY_ALGORITHMS = new Set([-7, -257]); // ES256, RS256
const CHALLENGE_MS = 2 * 60 * 1000;

/**
 * The browser origin and relying-party id passkeys are bound to: only over
 * HTTPS on a host name (the DuckDNS address), never plain HTTP or an IP.
 *
 * @param {Request} req
 */
function passkeyOrigin(req) {
  const host = req.headers.host ?? '';
  if (!(/** @type {any} */ (req.socket).encrypted) || !host) return undefined;
  const rpId = new URL(`https://${host}`).hostname;
  if (/^[\d.]+$|:/.test(rpId)) return undefined;
  return { origin: `https://${host}`, rpId };
}

const cookie = (/** @type {Request} */ req, /** @type {string} */ token) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? COOKIE_AGE : 0}${
    /** @type {any} */ (req.socket).encrypted ? '; Secure' : ''
  }`;

/**
 * Optional password for the notes server. With no password set nothing
 * changes; once one is set (from 設定 → 密碼) every client except this
 * machine signs in once per device and stays signed in.
 *
 * @param {string} file JSON holding the password hash and session digests
 *   (outside the versioned workspace files; written with mode 0600)
 */
const PUBLIC_PWA_PATHS = new Set([
  '/manifest.webmanifest',
  '/finance.webmanifest',
  '/apple-touch-icon.png',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/finance-icon.svg',
  '/finance-apple-touch-icon.png',
  '/finance-icon-192.png',
  '/finance-icon-512.png',
  '/finance-icon-maskable-512.png',
  '/diary.webmanifest',
  '/diary-icon.svg',
  '/diary-apple-touch-icon.png',
  '/diary-icon-192.png',
  '/diary-icon-512.png',
  '/diary-icon-maskable-512.png',
  '/app.webmanifest',
  '/app-icon.svg',
  '/app-apple-touch-icon.png',
  '/app-icon-192.png',
  '/app-icon-512.png',
  '/app-icon-maskable-512.png',
]);
/** @param {string | undefined} method @param {string} pathname */
const isPublicPwaAsset = (method, pathname) =>
  (method === 'GET' || method === 'HEAD') &&
  (PUBLIC_PWA_PATHS.has(pathname) ||
    /^\/splash-[a-z0-9-]+\.png$/.test(pathname));

/** @param {string} file */
export function createNotesAuth(file) {
  /** @type {Promise<AuthState> | undefined} */
  let loaded;
  const load = () =>
    (loaded ??= readFile(file, 'utf8').then(
      /** @returns {AuthState} */
      (text) => {
        const value = JSON.parse(text);
        return {
          password:
            typeof value.password === 'string' ? value.password : undefined,
          sessions: Array.isArray(value.sessions) ? value.sessions : [],
          passkeys: Array.isArray(value.passkeys) ? value.passkeys : [],
          userId: typeof value.userId === 'string' ? value.userId : undefined,
          tokens: Array.isArray(value.tokens) ? value.tokens : [],
          appKeys: Array.isArray(value.appKeys) ? value.appKeys : [],
          lockMinutes: APP_LOCK_MINUTES.includes(value.lockMinutes)
            ? value.lockMinutes
            : undefined,
          seen: value.seen && typeof value.seen === 'object' ? value.seen : {},
        };
      },
      (error) => {
        if (error.code === 'ENOENT')
          return /** @type {AuthState} */ ({ sessions: [], seen: {} });
        // A damaged file must not open the server: fail closed until fixed.
        loaded = undefined;
        throw error;
      }
    ));
  const save = async (/** @type {AuthState} */ state) => {
    // Last-use times only for sessions that still exist.
    state.seen = Object.fromEntries(
      Object.entries(state.seen ?? {}).filter(([key]) =>
        state.sessions.includes(key)
      )
    );
    // Unique per save: two saves sharing one temp name can interleave and leave a damaged file.
    const temporary = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(temporary, file);
  };
  const startSession = async (/** @type {AuthState} */ state) => {
    const token = randomBytes(32).toString('base64url');
    state.sessions = [...state.sessions, digest(token)].slice(-MAX_SESSIONS);
    state.seen = { ...state.seen, [digest(token)]: Date.now() };
    await save(state);
    return token;
  };
  // App 鎖定: a session idle longer than the lock time is ended, so the device signs in
  // again with Face ID or the password. Last use is kept in the auth file (state.seen),
  // so a server restart does not sign every device out.
  /** @type {Map<string, { count: number, at: number }>} */
  const failures = new Map();
  // shortcut: lockout counters live in memory and reset on restart; enough for a VPN-only server.
  const locked = (/** @type {string} */ address, now = Date.now()) => {
    const entry = failures.get(address);
    if (entry && now - entry.at > LOCK_MS) failures.delete(address);
    return (failures.get(address)?.count ?? 0) >= LOCK_AFTER;
  };
  const fail = (/** @type {string} */ address) =>
    failures.set(address, {
      count: (failures.get(address)?.count ?? 0) + 1,
      at: Date.now(),
    });

  /** @type {Map<string, number>} one-time passkey challenges and when they expire */
  const challenges = new Map();
  const newChallenge = () => {
    const now = Date.now();
    for (const [key, until] of challenges)
      if (until < now || challenges.size > 200) challenges.delete(key);
    const challenge = randomBytes(32).toString('base64url');
    challenges.set(challenge, now + CHALLENGE_MS);
    return challenge;
  };
  /**
   * Checks what every passkey answer carries: the challenge this server
   * issued (once), the page's origin, the host and that Face ID was used.
   *
   * @param {any} body
   * @param {'webauthn.create' | 'webauthn.get'} type
   * @param {{ origin: string, rpId: string }} expected
   */
  const ceremony = (body, type, expected) => {
    let client;
    try {
      client = JSON.parse(fromB64(body.clientDataJSON).toString('utf8'));
    } catch {
      return undefined;
    }
    const until = challenges.get(client?.challenge);
    challenges.delete(client?.challenge);
    const data = fromB64(body.authenticatorData);
    if (
      client?.type !== type ||
      !until ||
      until < Date.now() ||
      client.origin !== expected.origin ||
      data.length < 37 ||
      !data.subarray(0, 32).equals(sha256(expected.rpId)) ||
      // User present (0x01) and verified by Face ID / passcode (0x04).
      (data[32] & 0x05) !== 0x05
    )
      return undefined;
    return { data, counter: data.readUInt32BE(33) };
  };

  /** @param {Request} req */
  const signedIn = async (req) => {
    const state = await load();
    const token = sessionToken(req);
    if (!token || !state.sessions.includes(digest(token))) return false;
    const key = digest(token);
    const minutes = appLockMinutes(state);
    state.seen ??= {};
    const last = state.seen[key];
    const now = Date.now();
    if (minutes && (last === undefined || now - last > minutes * 60_000)) {
      state.sessions = state.sessions.filter((item) => item !== key);
      await save(state);
      return false;
    }
    state.seen[key] = now;
    // shortcut: the file copy lags up to a minute, so after a restart a session may lock that much early.
    if (last === undefined || now - last > 60_000) await save(state);
    return true;
  };

  /**
   * Answers /login and /api/auth/*, and refuses everything else while a
   * password is set and the request is neither signed in nor from this
   * machine. Resolves true when the request may continue.
   *
   * @param {Request} req
   * @param {Response} res
   */
  async function gate(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const address = req.socket.remoteAddress ?? '';
    const state = await load();
    if (url.pathname.startsWith('/api/auth/')) {
      await route(url.pathname, req, res, state, address);
      return false;
    }
    if (url.pathname === '/login') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      // Named after the app it returns to (/login?next=/diary shows 日記).
      const next = url.searchParams.get('next') ?? '';
      res.end(
        next.startsWith('/') && !next.startsWith('//')
          ? appPageHtml(LOGIN_PAGE, new URL(next, 'http://localhost'))
          : LOGIN_PAGE
      );
      return false;
    }
    if (isPublicPwaAsset(req.method ?? '', url.pathname)) return true;
    if (!state.password || isLoopback(address) || (await signedIn(req)))
      return true;
    const token = bearer(req);
    if (token) {
      if (locked(address)) {
        send(res, 429, { error: '嘗試次數過多，請 15 分鐘後再試' });
        return false;
      }
      const known = (state.tokens ?? []).some(
        (item) => item.digest === digest(token)
      );
      if (known && req.method === 'POST' && TOKEN_PATHS.has(url.pathname)) {
        failures.delete(address);
        return true;
      }
      if (!known) fail(address);
      send(res, known ? 403 : 401, {
        error: known ? '這個權杖只能加入快速記錄' : '權杖無效',
      });
      return false;
    }
    if (url.pathname.startsWith('/api/')) {
      send(res, 401, { error: '需要登入', code: 'AUTH' });
    } else if (
      req.method === 'GET' &&
      /text\/html/.test(req.headers.accept ?? '')
    ) {
      // In place, so the address (and the app's own links) stay the same.
      res.writeHead(401, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      // Each app's own manifest, so 加入主畫面 here keeps its icon and address.
      res.end(appPageHtml(LOGIN_PAGE, url));
    } else {
      res.writeHead(401, { 'Cache-Control': 'no-store' }).end();
    }
    return false;
  }

  /**
   * @param {string} pathname
   * @param {Request} req
   * @param {Response} res
   * @param {AuthState} state
   * @param {string} address
   */
  async function route(pathname, req, res, state, address) {
    const allowed = isLoopback(address) || (await signedIn(req));
    if (pathname === '/api/auth/status' && req.method === 'GET')
      return send(res, 200, {
        enabled: Boolean(state.password),
        signedIn: Boolean(state.password) && (await signedIn(req)),
        thisMachine: isLoopback(address),
        passkeys: state.passkeys?.length ?? 0,
        appKeys: state.appKeys?.length ?? 0,
        lockMinutes: appLockMinutes(state),
        // Names only, and only for a signed-in device.
        tokens: allowed
          ? (state.tokens ?? []).map(({ id, name, createdAt }) => ({
              id,
              name,
              createdAt,
            }))
          : [],
      });
    if (req.method !== 'POST') return send(res, 405, { error: '不支援的方法' });
    const body = await readJson(req);
    if (pathname === '/api/auth/login') {
      if (!state.password) return send(res, 409, { error: '尚未設定密碼' });
      if (locked(address))
        return send(res, 429, { error: '嘗試次數過多，請 15 分鐘後再試' });
      if (
        typeof body.password !== 'string' ||
        !(await passwordMatches(body.password, state.password))
      ) {
        fail(address);
        return send(res, 401, { error: '密碼不正確' });
      }
      failures.delete(address);
      const token = await startSession(state);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, token) });
    }
    if (pathname === '/api/auth/lock') {
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      if (!APP_LOCK_MINUTES.includes(body.minutes))
        return send(res, 400, { error: '不支援的鎖定時間' });
      state.lockMinutes = body.minutes;
      await save(state);
      return send(res, 200, { lockMinutes: body.minutes });
    }
    if (pathname === '/api/auth/logout') {
      const token = sessionToken(req);
      if (token) {
        state.sessions = state.sessions.filter(
          (item) => item !== digest(token)
        );
        await save(state);
      }
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, '') });
    }
    if (pathname === '/api/auth/password') {
      if (state.password && !allowed)
        return send(res, 401, { error: '需要登入', code: 'AUTH' });
      if (locked(address))
        return send(res, 429, { error: '嘗試次數過多，請 15 分鐘後再試' });
      if (
        state.password &&
        (typeof body.current !== 'string' ||
          !(await passwordMatches(body.current, state.password)))
      ) {
        fail(address);
        return send(res, 403, { error: '目前密碼不正確' });
      }
      if (typeof body.next !== 'string' || body.next.length < MIN_LENGTH)
        return send(res, 400, { error: `新密碼至少需要 ${MIN_LENGTH} 個字元` });
      state.password = await hashPassword(body.next);
      // Changing the password signs out every other device.
      state.sessions = [];
      const token = await startSession(state);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, token) });
    }
    if (pathname === '/api/auth/token/create') {
      if (!state.password) return send(res, 409, { error: '請先設定密碼' });
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      const token = `nt_${randomBytes(24).toString('base64url')}`;
      const item = {
        id: randomBytes(6).toString('hex'),
        digest: digest(token),
        name:
          String(body.name ?? '')
            .trim()
            .slice(0, 60) || 'iOS 捷徑',
        createdAt: new Date().toISOString(),
      };
      state.tokens = [...(state.tokens ?? []), item].slice(-20);
      await save(state);
      // The token itself is shown once; only its digest is kept.
      return send(res, 200, { token, id: item.id, name: item.name });
    }
    if (pathname === '/api/auth/token/revoke') {
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      state.tokens = (state.tokens ?? []).filter((item) => item.id !== body.id);
      await save(state);
      return send(res, 200, { ok: true });
    }
    // The iPhone app's Face ID: a key it keeps in the Keychain behind Face ID
    // signs in like the password. Only digests are kept here.
    if (pathname === '/api/auth/app-key/create') {
      if (!state.password) return send(res, 409, { error: '請先設定密碼' });
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      const key = `na_${randomBytes(32).toString('base64url')}`;
      state.appKeys = [...(state.appKeys ?? []), digest(key)].slice(-10);
      await save(state);
      return send(res, 200, { key });
    }
    if (pathname === '/api/auth/app-key/login') {
      if (locked(address))
        return send(res, 429, { error: '嘗試次數過多，請 15 分鐘後再試' });
      if (
        typeof body.key !== 'string' ||
        !(state.appKeys ?? []).includes(digest(body.key))
      ) {
        fail(address);
        return send(res, 401, {
          error: '這支 iPhone 的 Face ID 已失效，請用密碼登入',
        });
      }
      failures.delete(address);
      const token = await startSession(state);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, token) });
    }
    if (pathname === '/api/auth/app-key/remove') {
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      state.appKeys = [];
      await save(state);
      return send(res, 200, { ok: true });
    }
    if (pathname.startsWith('/api/auth/passkey/'))
      return passkeyRoute(pathname, req, res, state, address, allowed, body);
    return send(res, 404, { error: '找不到' });
  }

  /**
   * Face ID sign-in: a signed-in device adds a passkey, later sign-ins use it
   * instead of the password. The password stays as the fallback.
   *
   * @param {string} pathname
   * @param {Request} req
   * @param {Response} res
   * @param {AuthState} state
   * @param {string} address
   * @param {boolean} allowed
   * @param {any} body
   */
  async function passkeyRoute(
    pathname,
    req,
    res,
    state,
    address,
    allowed,
    body
  ) {
    const expected = passkeyOrigin(req);
    if (!expected)
      return send(res, 400, { error: 'Face ID 登入需要使用 HTTPS 網址' });
    const passkeys = state.passkeys ?? [];
    if (pathname === '/api/auth/passkey/options') {
      if (body.purpose === 'register') {
        if (!state.password) return send(res, 409, { error: '請先設定密碼' });
        if (!allowed)
          return send(res, 401, { error: '需要登入', code: 'AUTH' });
        if (!state.userId) {
          state.userId = randomBytes(16).toString('base64url');
          await save(state);
        }
        return send(res, 200, {
          challenge: newChallenge(),
          rpId: expected.rpId,
          userId: state.userId,
          exclude: passkeys
            .filter((key) => key.rpId === expected.rpId)
            .map((key) => key.id),
        });
      }
      if (!passkeys.length)
        return send(res, 409, { error: '尚未加入 Face ID 登入' });
      return send(res, 200, {
        challenge: newChallenge(),
        rpId: expected.rpId,
      });
    }
    if (pathname === '/api/auth/passkey/register') {
      if (!state.password) return send(res, 409, { error: '請先設定密碼' });
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      const checked = ceremony(body, 'webauthn.create', expected);
      const id = typeof body.id === 'string' ? body.id : '';
      if (
        !checked ||
        !/^[A-Za-z0-9_-]{1,1024}$/.test(id) ||
        !PASSKEY_ALGORITHMS.has(body.algorithm)
      )
        return send(res, 400, { error: '無法加入 Face ID，請再試一次' });
      try {
        createPublicKey({
          key: fromB64(body.publicKey),
          format: 'der',
          type: 'spki',
        });
      } catch {
        return send(res, 400, { error: '無法加入 Face ID，請再試一次' });
      }
      state.passkeys = [
        ...passkeys.filter((key) => key.id !== id),
        {
          id,
          publicKey: body.publicKey,
          algorithm: body.algorithm,
          rpId: expected.rpId,
          counter: checked.counter,
          createdAt: new Date().toISOString(),
        },
      ].slice(-20);
      await save(state);
      return send(res, 200, { ok: true, passkeys: state.passkeys.length });
    }
    if (pathname === '/api/auth/passkey/login') {
      if (locked(address))
        return send(res, 429, { error: '嘗試次數過多，請 15 分鐘後再試' });
      const key = passkeys.find(
        (item) => item.id === body.id && item.rpId === expected.rpId
      );
      const checked = key && ceremony(body, 'webauthn.get', expected);
      let valid = false;
      if (key && checked)
        try {
          valid = verify(
            'sha256',
            Buffer.concat([checked.data, sha256(fromB64(body.clientDataJSON))]),
            createPublicKey({
              key: fromB64(key.publicKey),
              format: 'der',
              type: 'spki',
            }),
            fromB64(body.signature)
          );
        } catch {
          valid = false;
        }
      // A counter that does not grow means a copied key (iCloud passkeys stay at 0).
      if (valid && key && checked && (checked.counter || key.counter))
        valid = checked.counter > key.counter;
      if (!valid || !key || !checked) {
        fail(address);
        return send(res, 401, { error: 'Face ID 登入失敗，請改用密碼' });
      }
      failures.delete(address);
      key.counter = checked.counter;
      const token = await startSession(state);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, token) });
    }
    if (pathname === '/api/auth/passkey/remove') {
      if (!allowed) return send(res, 401, { error: '需要登入', code: 'AUTH' });
      state.passkeys = [];
      await save(state);
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: '找不到' });
  }

  return { gate };
}

const LOGIN_PAGE = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="筆記">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f2f2f7">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000">
<title>登入筆記</title>
<style>
  :root { font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; background: #f2f2f7; color: #000; -webkit-tap-highlight-color: transparent; }
  @media (prefers-color-scheme: dark) { :root { background: #000; color: #fff; } input { background: #1c1c1e !important; color: #fff; } #passkey { background: rgba(10, 132, 255, .2); color: #0a84ff; } }
  @media (display-mode: standalone) { html, body { overscroll-behavior-y: none; } }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: env(safe-area-inset-top) 24px env(safe-area-inset-bottom); box-sizing: border-box; }
  form { width: min(100%, 360px); display: grid; gap: 12px; }
  .brand { display: flex; flex-direction: column; align-items: center; gap: 12px; margin-bottom: 12px; -webkit-user-select: none; user-select: none; }
  .brand img { width: 64px; height: 64px; border-radius: 16px; box-shadow: 0 4px 16px rgba(0, 0, 0, .12); }
  h1 { font-size: 28px; font-weight: 700; margin: 0; letter-spacing: -.3px; }
  input { font-size: 17px; min-height: 48px; padding: 12px 16px; border: 0; border-radius: 14px; background: #fff; box-sizing: border-box; }
  button { font-size: 17px; font-weight: 600; min-height: 48px; padding: 12px 16px; border: 0; border-radius: 14px; background: #007aff; color: #fff; touch-action: manipulation; -webkit-user-select: none; user-select: none; transition: transform .12s ease, opacity .12s ease; cursor: pointer; }
  button:active:not(:disabled) { transform: scale(.98); opacity: .9; }
  button:disabled { opacity: .5; }
  #passkey { background: rgba(0, 122, 255, .12); color: #007aff; }
  p { margin: 0; min-height: 1.4em; color: #ff3b30; font-size: 15px; text-align: center; }
  .hidden { position: absolute; left: -9999px; }
</style>
</head>
<body>
<form>
  <div class="brand">
    <img src="/apple-touch-icon.png" alt="" width="64" height="64">
    <h1>筆記</h1>
  </div>
  <input class="hidden" name="username" autocomplete="username" value="notes" aria-hidden="true" tabindex="-1">
  <label for="password" class="hidden">密碼</label>
  <input id="password" name="password" type="password" autocomplete="current-password" placeholder="密碼" required autofocus>
  <button>登入</button>
  <button type="button" id="passkey" hidden>使用 Face ID 登入</button>
  <p role="alert"></p>
</form>
<script>
  const form = document.querySelector('form');
  const message = document.querySelector('p');
  const passkey = document.getElementById('passkey');
  const goNext = () => {
    const next = new URLSearchParams(location.search).get('next') || '';
    location.replace(
      /^\\/(?![\\/\\\\])/.test(next)
        ? next
        : location.pathname === '/login' ? '/app' : location.href
    );
  };
  const toB64 = (buffer) =>
    btoa(String.fromCharCode(...new Uint8Array(buffer)))
      .replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const fromB64 = (text) =>
    Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const post = async (url, body) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(data.error || '登入失敗'), { status: response.status });
    return data;
  };
  // In the iPhone app passkeys do not work: a key in its Keychain, behind Face ID, does.
  const native = window.webkit?.messageHandlers?.native;
  const ask = (message) => native.postMessage(message);
  // 'saved', 'none' (Face ID ready, no key yet) or 'unavailable'.
  const keyState = native ? ask({ type: 'hasKey' }).catch(() => 'unavailable') : null;
  if (native)
    keyState.then((state) => {
      passkey.hidden = state !== 'saved';
      if (state === 'saved') form.password.blur();
    });
  else if (window.PublicKeyCredential && isSecureContext)
    fetch('/api/auth/status').then((r) => r.json()).then((status) => {
      passkey.hidden = !status.passkeys;
      // Face ID first: keep the keyboard from covering its button.
      if (status.passkeys) form.password.blur();
    }).catch(() => {});
  passkey.addEventListener('click', async () => {
    passkey.disabled = true;
    message.textContent = '';
    try {
      if (native) {
        const key = await ask({ type: 'unlock' });
        await post('/api/auth/app-key/login', { key }).catch(async (error) => {
          if (error.status === 401) {
            await ask({ type: 'forgetKey' });
            passkey.hidden = true;
          }
          throw error;
        });
        return goNext();
      }
      const options = await post('/api/auth/passkey/options', { purpose: 'login' });
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: fromB64(options.challenge),
          rpId: options.rpId,
          userVerification: 'required',
          timeout: 60000,
        },
      });
      await post('/api/auth/passkey/login', {
        id: credential.id,
        clientDataJSON: toB64(credential.response.clientDataJSON),
        authenticatorData: toB64(credential.response.authenticatorData),
        signature: toB64(credential.response.signature),
      });
      goNext();
    } catch (error) {
      message.textContent =
        error.name === 'NotAllowedError' ? '已取消 Face ID' : error.message || '登入失敗';
      passkey.disabled = false;
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    message.textContent = '';
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: form.password.value }),
      });
      if (!response.ok) throw new Error((await response.json()).error || '登入失敗');
      // The app's Face ID for next time; a failure only means the password again.
      if (native && (await keyState) !== 'unavailable')
        await post('/api/auth/app-key/create', {})
          .then(({ key }) => ask({ type: 'saveKey', key }))
          .catch(() => {});
      goNext();
    } catch (error) {
      message.textContent = error.message || '無法連線到筆記伺服器';
      button.disabled = false;
    }
  });
</script>
</body>
</html>
`;
