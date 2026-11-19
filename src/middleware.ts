import { defineMiddleware } from 'astro:middleware';
import fs from 'node:fs';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  // Images
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  // Videos
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  // Audio
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.oga': 'audio/ogg',
  '.m4a': 'audio/mp4',
  // Documents
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  // Fonts
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
};

const isAssetFile = (file: string): boolean => {
  const ext = path.extname(file).toLowerCase();
  return Object.keys(MIME_TYPES).includes(ext);
};

export const onRequest = defineMiddleware(async (context, next) => {
  const { url } = context;
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    // A broken escape such as `%E0%A4%A` names no content asset.
    return next();
  }

  // Check if this is a request for an asset
  if (isAssetFile(pathname)) {
    // Try to find the asset in content directory
    const contentDir = path.resolve(process.cwd(), 'content');
    const assetPath = path.join(contentDir, pathname);

    if (fs.existsSync(assetPath)) {
      // Serve the asset from content directory
      const ext = path.extname(assetPath).toLowerCase();
      const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
      const assetBuffer = fs.readFileSync(assetPath);

      return new Response(assetBuffer, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }
  }

  // Continue to next middleware/route
  return next();
});
