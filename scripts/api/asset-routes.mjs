// @ts-check
/** @import { RouteServices } from './route-services' */
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import {
  HTML_SANDBOX_CSP,
  INLINE,
  MIME_TYPES,
  sandboxed,
} from '../content/attachment-types.mjs';
import { ContentError } from '../content/content-store.mjs';
import { imagePreview } from '../content/image-preview.mjs';
import { PASS } from './route-table.mjs';

// Whole files up to this size are sent in one piece; larger ones are streamed.
const STREAM_FROM = 1024 * 1024;

/**
 * Workspace attachments read back from the pages folder, and the notes
 * workspace HTML.
 *
 * @param {Pick<RouteServices, 'BLOG_DIR' | 'serveRoot' | 'htmlProvider' | 'sendHtml'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createAssetRoutes({
  BLOG_DIR,
  serveRoot,
  htmlProvider,
  sendHtml,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/assets',
      handler: async ({ req, res, url }) => {
        const root = await realpath(BLOG_DIR);
        const target = path.resolve(root, url.searchParams.get('path') || '');
        const resolved = (/** @type {string} */ file) =>
          realpath(file).catch((error) => {
            if (error.code === 'ENOENT')
              throw new ContentError('找不到附件。', 404);
            throw error;
          });
        if (
          !target.startsWith(`${root}${path.sep}`) ||
          path
            .relative(root, target)
            .split(path.sep)
            .some((part) => part.startsWith('.')) ||
          (await resolved(target)) !== target ||
          /\.mdx?$/.test(target)
        )
          throw new ContentError('Invalid attachment', 403);
        const extension = path.extname(target).toLowerCase();
        res.setHeader(
          'Content-Type',
          MIME_TYPES[extension] || 'application/octet-stream'
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (sandboxed(extension))
          res.setHeader('Content-Security-Policy', HTML_SANDBOX_CSP);
        // Documents, archives and code download instead of opening here.
        if (!INLINE(extension))
          res.setHeader(
            'Content-Disposition',
            `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(target))}`
          );
        // Phones get a smaller copy of a photo; the original stays as it is.
        const width = Number(url.searchParams.get('w'));
        if (width && !req.headers.range) {
          const preview = await imagePreview(target, width).catch(() => null);
          if (preview) {
            res.setHeader('Content-Type', 'image/webp');
            res.end(preview);
            return;
          }
        }
        const file = await open(target).catch((error) => {
          if (error.code === 'ENOENT')
            throw new ContentError('找不到附件。', 404);
          throw error;
        });
        // Video players (Safari in particular) need byte ranges to play and seek.
        res.setHeader('Accept-Ranges', 'bytes');
        try {
          const { size } = await file.stat();
          const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
          let start = 0,
            end = size - 1;
          if (range && (range[1] || range[2])) {
            start = range[1]
              ? Number(range[1])
              : Math.max(0, size - Number(range[2]));
            end =
              range[1] && range[2]
                ? Math.min(Number(range[2]), size - 1)
                : size - 1;
            if (start >= size || start > end) {
              res.statusCode = 416;
              res.setHeader('Content-Range', `bytes */${size}`);
              res.end();
              return;
            }
            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
          } else if (size <= STREAM_FROM) {
            // Whole and small: one end(), so text attachments stay compressed.
            res.end(await file.readFile());
            return;
          }
          // Only the requested bytes are read: a video's many range requests
          // no longer each load the whole file into memory.
          res.setHeader('Content-Length', end - start + 1);
          await pipeline(
            file.createReadStream({ start, end, autoClose: false }),
            res
          ).catch(() => res.destroy());
        } finally {
          await file.close();
        }
        return;
      },
    },
    {
      method: 'GET',
      path: (pathname) =>
        [
          '/cms',
          '/cms/',
          '/app',
          '/app/',
          '/notes',
          '/notes/',
          '/note',
          '/note/',
          '/finance',
          '/finance/',
          '/diary',
          '/diary/',
          '/journal',
          '/journal/',
        ].includes(pathname) ||
        (serveRoot && pathname === '/'),
      handler: async ({ res, url }) => {
        // Every server passes htmlProvider; without one (API tests or an API
        // assembled on its own) the request goes on to the next handler.
        if (!htmlProvider) return PASS;
        const html = await htmlProvider();
        sendHtml(res, 200, appPageHtml(html, url));
        return;
      },
    },
  ];
}

/**
 * 帳本, 日記 and the bare /app launcher: the same page installed as its own
 * home-screen icon. /app?… stays 筆記 for old links. The service worker
 * rewrites its offline copy the same way (notes/service-worker.js).
 * @param {string} html @param {URL} url
 */
export function appPageHtml(html, url) {
  const [id, name] = url.pathname.startsWith('/finance')
    ? ['finance', '帳本']
    : /^\/(diary|journal)\/?$/.test(url.pathname)
      ? ['diary', '日記']
      : /^(\/app)?\/?$/.test(url.pathname) && !url.search
        ? ['app', 'App']
        : [];
  if (!id) return html;
  return (
    html
      .replace('/manifest.webmanifest', `/${id}.webmanifest`)
      .replace('<title>筆記工作區</title>', `<title>${name}</title>`)
      .replace(
        'rel="icon" href="/icon.svg"',
        `rel="icon" href="/${id}-icon.svg"`
      )
      .replace(
        'rel="apple-touch-icon" href="/apple-touch-icon.png"',
        `rel="apple-touch-icon" href="/${id}-apple-touch-icon.png"`
      )
      .replace(
        'name="apple-mobile-web-app-title" content="筆記"',
        `name="apple-mobile-web-app-title" content="${name}"`
      )
      // The login page's own heading and logo.
      .replace(
        '<img src="/apple-touch-icon.png"',
        `<img src="/${id}-apple-touch-icon.png"`
      )
      .replace('<h1>筆記</h1>', `<h1>${name}</h1>`)
  );
}
