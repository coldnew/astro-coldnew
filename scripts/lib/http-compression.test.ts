import { createServer, request, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterEach, expect, test } from 'vitest';
import { createCompression, pickEncoding } from './http-compression.mjs';

const big = JSON.stringify({ text: '筆記'.repeat(2000) });
let close: (() => void) | undefined;
afterEach(() => close?.());

async function serve(
  route: (path: string, res: ServerResponse) => void,
  cache = new Map<string, Buffer>()
) {
  const compressResponse = createCompression({ cache });
  const server = createServer((req, res) => {
    const path = req.url ?? '/';
    compressResponse(req, res, path.startsWith('/assets/') ? path : undefined);
    route(path, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  close = () => server.close();
  const { port } = server.address() as AddressInfo;
  return (path: string, encoding = 'gzip, deflate, br', method = 'GET') =>
    new Promise<{ headers: Record<string, unknown>; body: Buffer }>(
      (resolve, reject) => {
        const req = request(
          {
            host: '127.0.0.1',
            port,
            path,
            method,
            headers: encoding ? { 'Accept-Encoding': encoding } : {},
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () =>
              resolve({ headers: res.headers, body: Buffer.concat(chunks) })
            );
          }
        );
        req.on('error', reject);
        req.end();
      }
    );
}

test('picks Brotli, then gzip, and honours q=0', () => {
  expect(pickEncoding('gzip, deflate, br')).toBe('br');
  expect(pickEncoding('gzip;q=1.0, br;q=0')).toBe('gzip');
  expect(pickEncoding('deflate')).toBeUndefined();
  expect(pickEncoding(undefined)).toBeUndefined();
});

test('compresses JSON written with setHeader and end', async () => {
  const get = await serve((_path, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(big);
  });
  const br = await get('/api/workspace/pages');
  expect(br.headers['content-encoding']).toBe('br');
  expect(br.headers.vary).toBe('Accept-Encoding');
  expect(brotliDecompressSync(br.body).toString()).toBe(big);
  expect(br.body.length).toBeLessThan(big.length / 4);
  const gzip = await get('/api/workspace/pages', 'gzip');
  expect(gzip.headers['content-encoding']).toBe('gzip');
  expect(gunzipSync(gzip.body).toString()).toBe(big);
  const plain = await get('/api/workspace/pages', '');
  expect(plain.headers['content-encoding']).toBeUndefined();
  expect(plain.body.toString()).toBe(big);
});

test('keeps the compressed form of immutable assets only', async () => {
  const cache = new Map<string, Buffer>();
  const get = await serve((_path, res) => {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(Buffer.from(big));
  }, cache);
  const first = await get('/assets/app-1.js');
  const second = await get('/assets/app-1.js');
  expect(second.body.equals(first.body)).toBe(true);
  expect(brotliDecompressSync(second.body).toString()).toBe(big);
  await get('/app.js');
  expect([...cache.keys()]).toEqual(['br:/assets/app-1.js']);
});

test('leaves streams, sent headers, small, binary, error and HEAD responses alone', async () => {
  const get = await serve((path, res) => {
    if (path === '/stream') {
      res.setHeader('Content-Type', 'text/event-stream');
      res.write('data: 1\n\n');
      res.end(big);
    } else if (path === '/head-sent') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(big);
    } else if (path === '/small') {
      res.setHeader('Content-Type', 'application/json');
      res.end('{"ok":true}');
    } else if (path === '/image') {
      res.setHeader('Content-Type', 'image/png');
      res.end(Buffer.from(big));
    } else {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(big);
    }
  });
  for (const path of ['/stream', '/head-sent', '/small', '/image', '/missing'])
    expect((await get(path)).headers['content-encoding'], path).toBeUndefined();
  expect((await get('/stream')).body.toString()).toBe(`data: 1\n\n${big}`);
  const head = await get('/small', 'br', 'HEAD');
  expect(head.headers['content-encoding']).toBeUndefined();
});
