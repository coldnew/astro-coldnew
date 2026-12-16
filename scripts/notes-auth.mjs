// @ts-check
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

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

/** @typedef {{ password?: string, sessions: string[] }} AuthState */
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
    if (text.length > 4096)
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
        };
      },
      (error) => {
        if (error.code === 'ENOENT')
          return /** @type {AuthState} */ ({ sessions: [] });
        // A damaged file must not open the server: fail closed until fixed.
        loaded = undefined;
        throw error;
      }
    ));
  const save = async (/** @type {AuthState} */ state) => {
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(temporary, file);
  };
  const startSession = async (/** @type {AuthState} */ state) => {
    const token = randomBytes(32).toString('base64url');
    state.sessions = [...state.sessions, digest(token)].slice(-MAX_SESSIONS);
    await save(state);
    return token;
  };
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

  /** @param {Request} req */
  const signedIn = async (req) => {
    const state = await load();
    const token = sessionToken(req);
    return Boolean(token) && state.sessions.includes(digest(token));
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
      res.end(LOGIN_PAGE);
      return false;
    }
    if (!state.password || isLoopback(address) || (await signedIn(req)))
      return true;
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
      res.end(LOGIN_PAGE);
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
<title>登入筆記</title>
<style>
  :root { font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; background: #f2f2f7; color: #000; }
  @media (prefers-color-scheme: dark) { :root { background: #000; color: #fff; } input { background: #1c1c1e !important; color: #fff; } }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: env(safe-area-inset-top) 20px env(safe-area-inset-bottom); }
  form { width: min(100%, 360px); display: grid; gap: 12px; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  input { font-size: 17px; padding: 14px 16px; border: 0; border-radius: 12px; background: #fff; }
  button { font-size: 17px; font-weight: 600; padding: 14px; border: 0; border-radius: 12px; background: #007aff; color: #fff; }
  button:disabled { opacity: .5; }
  p { margin: 0; min-height: 1.4em; color: #ff3b30; font-size: 15px; }
  .hidden { position: absolute; left: -9999px; }
</style>
</head>
<body>
<form>
  <h1>筆記</h1>
  <input class="hidden" name="username" autocomplete="username" value="notes" aria-hidden="true" tabindex="-1">
  <label for="password" class="hidden">密碼</label>
  <input id="password" name="password" type="password" autocomplete="current-password" placeholder="密碼" required autofocus>
  <button>登入</button>
  <p role="alert"></p>
</form>
<script>
  const form = document.querySelector('form');
  const message = document.querySelector('p');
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
      const next = new URLSearchParams(location.search).get('next') || '';
      location.replace(
        /^\\/(?![\\/\\\\])/.test(next)
          ? next
          : location.pathname === '/login' ? '/app' : location.href
      );
    } catch (error) {
      message.textContent = error.message || '無法連線到筆記伺服器';
      button.disabled = false;
    }
  });
</script>
</body>
</html>
`;
