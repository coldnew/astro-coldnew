// @ts-check
/** @import { RouteServices } from './route-services' */
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import {
  HTML_SANDBOX_CSP,
  INLINE,
  MIME_TYPES,
  sandboxed,
} from '../attachment-types.mjs';
import { ContentError } from '../content-store.mjs';
import { PASS } from './route-table.mjs';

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
        const bytes = await readFile(target);
        // Video players (Safari in particular) need byte ranges to play and seek.
        res.setHeader('Accept-Ranges', 'bytes');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (range && (range[1] || range[2])) {
          const size = bytes.length;
          const start = range[1]
            ? Number(range[1])
            : Math.max(0, size - Number(range[2]));
          const end =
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
          res.end(bytes.subarray(start, end + 1));
          return;
        }
        res.end(bytes);
        return;
      },
    },
    {
      method: 'GET',
      path: (pathname) =>
        ['/cms', '/cms/', '/app', '/app/', '/finance', '/finance/'].includes(
          pathname
        ) ||
        (serveRoot && pathname === '/'),
      handler: async ({ res, url }) => {
        // Every server passes htmlProvider; without one (API tests or an API
        // assembled on its own) the request goes on to the next handler.
        if (!htmlProvider) return PASS;
        const html = await htmlProvider();
        // 帳本: the same app installed as its own home-screen icon.
        sendHtml(
          res,
          200,
          url.pathname.startsWith('/finance')
            ? html
                .replace('/manifest.webmanifest', '/finance.webmanifest')
                .replace('<title>筆記工作區</title>', '<title>帳本</title>')
                .replace(
                  'name="apple-mobile-web-app-title" content="筆記"',
                  'name="apple-mobile-web-app-title" content="帳本"'
                )
            : html
        );
        return;
      },
    },
  ];
}
