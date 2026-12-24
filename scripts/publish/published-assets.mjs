import { createReadStream } from 'node:fs';
import { cp, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatedContentDir } from '../workspace/workspace-paths.mjs';

/** The generated directory contains only manifest-selected, immutable assets. */
export async function copyPublishedAssets(output) {
  const destination = output instanceof URL ? fileURLToPath(output) : output;
  await mkdir(path.join(destination, 'blog'), { recursive: true });
  try {
    await cp(
      path.join(generatedContentDir(), 'blog/_assets'),
      path.join(destination, 'blog/_assets'),
      { recursive: true }
    );
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

const ASSET = /^\/blog\/_assets\/([a-f0-9]{64}\.[a-z0-9]{1,8})$/;
const TYPES = {
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
};

/** Dev-server middleware for the content-addressed files the build copies. */
export async function servePublishedAssets(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const name = ASSET.exec((req.url ?? '').split(/[?#]/)[0])?.[1];
  if (!name) return next();
  const file = path.join(generatedContentDir(), 'blog/_assets', name);
  let info;
  try {
    info = await stat(file);
  } catch {
    return next();
  }
  if (!info.isFile()) return next();
  res.setHeader(
    'Content-Type',
    TYPES[path.extname(name)] ?? 'application/octet-stream'
  );
  res.setHeader('Content-Length', info.size);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (path.extname(name) === '.html')
    res.setHeader(
      'Content-Security-Policy',
      'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox'
    );
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', next).pipe(res);
}
