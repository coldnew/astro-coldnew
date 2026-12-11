// @ts-check
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** @typedef {'br' | 'gzip'} Encoding */

// Text-like bodies only. Event streams, images, media and archives pass
// through: they are streamed or already compressed.
const COMPRESSIBLE =
  /^(?:text\/(?!event-stream)|application\/(?:json|javascript|manifest\+json|wasm|xml)|image\/svg\+xml)/i;
const MIN_BYTES = 1024;
const CACHE_LIMIT = 512;

/**
 * Best encoding the client accepts: Brotli, then gzip.
 * @param {string | string[] | undefined} header
 * @returns {Encoding | undefined}
 */
export function pickEncoding(header) {
  const accepted = new Set();
  for (const part of String(header ?? '').split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    if (name && !(q && Number(q.slice(2)) === 0)) accepted.add(name);
  }
  if (accepted.has('br')) return 'br';
  if (accepted.has('gzip')) return 'gzip';
  return undefined;
}

/**
 * @param {Buffer} body
 * @param {Encoding} encoding
 * @param {boolean} thorough slower, smaller output for bodies compressed once
 */
function compress(body, encoding, thorough) {
  if (encoding === 'gzip') return gzipSync(body, { level: thorough ? 9 : 6 });
  return brotliCompressSync(body, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: thorough ? 9 : 4,
      [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
    },
  });
}

/**
 * Compress a response that is written in one `res.end(body)` with headers
 * set by `setHeader`. Anything already started (`writeHead` with headers,
 * `write`, streams and event streams) is left exactly as it is.
 * @param {{ cache?: Map<string, Buffer> }} [options] `cache` holds the
 *   compressed form of immutable bodies, keyed by the caller.
 */
export function createCompression({ cache = new Map() } = {}) {
  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {string} [cacheKey] set only for bodies that never change
   */
  return function compressResponse(req, res, cacheKey) {
    const encoding = pickEncoding(req.headers['accept-encoding']);
    if (!encoding || req.method === 'HEAD') return;
    // Node's overloads do not fit a pass-through wrapper.
    const write = /** @type {(...args: any[]) => any} */ (res.write);
    const end = /** @type {(...args: any[]) => any} */ (res.end);
    let streamed = false;
    res.write = /** @type {any} */ function (/** @type {any[]} */ ...args) {
      streamed = true;
      return write.apply(this, args);
    };
    res.end = /** @type {any} */ function (
      /** @type {any} */ chunk,
      /** @type {any[]} */ ...rest
    ) {
      const type = String(res.getHeader('Content-Type') ?? '');
      if (
        streamed ||
        res.headersSent ||
        chunk == null ||
        typeof chunk === 'function' ||
        res.statusCode !== 200 ||
        res.hasHeader('Content-Encoding') ||
        res.hasHeader('Content-Range') ||
        !COMPRESSIBLE.test(type)
      )
        return end.call(this, chunk, ...rest);
      const body = Buffer.isBuffer(chunk)
        ? chunk
        : typeof chunk === 'string'
          ? Buffer.from(
              chunk,
              /** @type {BufferEncoding} */ (
                typeof rest[0] === 'string' ? rest[0] : 'utf8'
              )
            )
          : Buffer.from(chunk);
      if (body.length < MIN_BYTES) return end.call(this, chunk, ...rest);
      const key = cacheKey && `${encoding}:${cacheKey}`;
      let packed = key ? cache.get(key) : undefined;
      if (!packed) {
        packed = compress(body, encoding, Boolean(key));
        if (key) {
          if (cache.size >= CACHE_LIMIT)
            cache.delete(cache.keys().next().value ?? '');
          cache.set(key, packed);
        }
      }
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      const done = rest.find((arg) => typeof arg === 'function');
      return done ? end.call(this, packed, done) : end.call(this, packed);
    };
  };
}
