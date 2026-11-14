import { readFile } from 'node:fs/promises';
import type { RequestListener } from 'node:http';
import { createSecureContext } from 'node:tls';

export async function loadNotesTransport(env: NodeJS.ProcessEnv = process.env) {
  const certPath = env.NOTES_TLS_CERT;
  const keyPath = env.NOTES_TLS_KEY;
  if (Boolean(certPath) !== Boolean(keyPath))
    throw new Error(
      'NOTES_TLS_CERT and NOTES_TLS_KEY must be configured together'
    );
  const hasRedirect =
    env.NOTES_HTTP_PORT !== undefined || Boolean(env.NOTES_HTTPS_ORIGIN);
  if (
    hasRedirect &&
    (!certPath || !env.NOTES_HTTPS_ORIGIN || env.NOTES_HTTP_PORT === undefined)
  )
    throw new Error(
      'HTTP redirect requires TLS, NOTES_HTTP_PORT and NOTES_HTTPS_ORIGIN'
    );
  let redirect: { port: number; origin: string } | undefined;
  if (hasRedirect) {
    const port = Number(env.NOTES_HTTP_PORT);
    if (
      !/^\d+$/.test(env.NOTES_HTTP_PORT ?? '') ||
      !Number.isInteger(port) ||
      port < 0 ||
      port > 65535
    )
      throw new Error('NOTES_HTTP_PORT must be a port number');
    const origin = new URL(env.NOTES_HTTPS_ORIGIN ?? '');
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      throw new Error(
        'NOTES_HTTPS_ORIGIN must be an HTTPS origin without path or credentials'
      );
    redirect = { port, origin: origin.origin };
  }
  if (!certPath || !keyPath) return { tls: undefined, redirect };
  let cert: Buffer, key: Buffer;
  try {
    [cert, key] = await Promise.all([readFile(certPath), readFile(keyPath)]);
  } catch {
    throw new Error('Unable to read NOTES_TLS_CERT / NOTES_TLS_KEY');
  }
  // Validate before opening any listener; invalid TLS must never fall back to HTTP.
  try {
    createSecureContext({ cert, key, minVersion: 'TLSv1.2' });
  } catch {
    throw new Error('Invalid or mismatched NOTES_TLS_CERT / NOTES_TLS_KEY');
  }
  return { tls: { cert, key, minVersion: 'TLSv1.2' as const }, redirect };
}

/** A fixed configured origin prevents Host-header redirects to other machines. */
export function httpsRedirect(origin: string): RequestListener {
  return (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(426, {
        'Content-Type': 'text/plain; charset=utf-8',
        Connection: 'close',
      });
      res.end('請使用 HTTPS 網址讀寫筆記。');
      return;
    }
    const target = req.url ?? '/';
    if (!target.startsWith('/')) {
      res.writeHead(400).end();
      return;
    }
    res.writeHead(308, { Location: `${origin}${target}` }).end();
  };
}
