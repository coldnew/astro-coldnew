import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import path from 'node:path';

// The paths ios/App/LocalWeb.swift answers with notes/index.html.
const APP_PAGES = new Set([
  '/',
  '/app',
  '/notes',
  '/note',
  '/finance',
  '/diary',
  '/journal',
  '/cms',
]);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};
/** Offline, the native App still opens its built-in UI; only the server is gone. */
async function appFile(ui, req) {
  if (!ui || (req.method !== 'GET' && req.method !== 'HEAD')) return;
  const { pathname } = new URL(req.url, 'http://x');
  const page = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  const relative = APP_PAGES.has(page) ? 'notes/index.html' : page.slice(1);
  const file = path.resolve(ui, relative);
  if (!relative || !file.startsWith(path.resolve(ui) + path.sep)) return;
  try {
    return { body: await readFile(file), type: TYPES[path.extname(file)] };
  } catch {}
}

/** Fixture-only fault injection: actually reset established streams, not just navigator flags. */
export async function createNotesNetworkProxy(upstream, { ui } = {}) {
  const target = new URL(upstream);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1')
    throw new Error('Fixture proxy must target its loopback server');
  let online = true;
  let faultFor;
  const sockets = new Set();
  const requests = new Set();
  const server = createServer(async (req, res) => {
    try {
      if (!online) {
        const local = await appFile(ui, req);
        if (!local) {
          req.socket.destroy();
          return;
        }
        res.writeHead(200, {
          'Content-Type': local.type ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        res.end(req.method === 'HEAD' ? undefined : local.body);
        return;
      }
      const fault = faultFor?.({
        url: new URL(req.url, upstream),
        method: req.method,
        headers: req.headers,
      });
      if (fault?.hold) await fault.hold;
      if (!online || req.destroyed || res.destroyed) {
        req.socket.destroy();
        return;
      }
      if (fault?.status) {
        req.resume();
        res.writeHead(fault.status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(
          fault.body ?? JSON.stringify({ error: 'Injected proxy failure' })
        );
        return;
      }
      const forwarded = request(
        {
          hostname: target.hostname,
          port: target.port,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (response) => {
          if (fault?.dropResponse) {
            response.on('end', () => res.destroy());
            response.resume();
            return;
          }
          res.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(res);
        }
      );
      requests.add(forwarded);
      forwarded.on('close', () => requests.delete(forwarded));
      forwarded.on('error', () => res.destroy());
      res.on('close', () => forwarded.destroy());
      req.pipe(forwarded);
    } catch {
      res.destroy();
    }
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let closed;
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    setFault(handler) {
      faultFor = handler;
    },
    setOnline(value) {
      online = value;
      if (!online) {
        for (const socket of sockets) socket.destroy();
        for (const pending of requests) pending.destroy();
      }
    },
    close() {
      closed ??= new Promise((resolve, reject) => {
        online = false;
        for (const socket of sockets) socket.destroy();
        for (const pending of requests) pending.destroy();
        server.close((error) => (error ? reject(error) : resolve()));
      });
      return closed;
    },
  };
}
