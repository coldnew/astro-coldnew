// @ts-check
/** @import { RouteServices } from './route-services' */
import { ContentError } from '../content/content-store.mjs';
import { marketHistory } from '../integrations/market-history.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Finance routes: receipt upload, download and removal, then every other
 * finance path, handed to the finance API.
 *
 * @param {Pick<RouteServices, 'finance' | 'withSource' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createFinanceRoutes({
  finance,
  withSource,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      // Public market data for blog charts; reads no workspace or ledger.
      method: 'GET',
      path: '/api/cms/market/history',
      handler: async ({ res, url }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(
          res,
          200,
          await marketHistory(
            url.searchParams.get('symbol'),
            url.searchParams.get('months'),
            { market: url.searchParams.get('market') || undefined }
          )
        );
        return;
      },
    },
    {
      // Server-wide market data settings (設定 → 行情); the key never
      // comes back.
      method: 'GET',
      path: '/api/cms/market/settings',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await finance.marketSettings());
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/market/settings',
      handler: async ({ req, res }) => {
        res.setHeader('Cache-Control', 'no-store');
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, await finance.saveMarketSettings(payload));
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/market/settings/test',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await finance.testTiingo());
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/finance/receipts/upload',
      handler: async ({ req, res, url }) => {
        /** @type {Buffer[]} */
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 10 * 1024 * 1024)
            throw new ContentError('收據檔案超過 10 MB', 413);
          chunks.push(chunk);
        }
        sendJson(
          res,
          200,
          await withSource(() =>
            finance.uploadReceipt(url, Buffer.concat(chunks))
          )
        );
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/finance/receipt',
      handler: async ({ res, url }) => {
        const { bytes, type } = await withSource(() =>
          finance.readReceipt(url)
        );
        res.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': 'private, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(bytes);
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/finance/logo',
      handler: async ({ res, url }) => {
        const { bytes, type } = await withSource(() => finance.readLogo(url));
        res.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': 'private, max-age=604800',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'",
        });
        res.end(bytes);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/finance/receipts/delete',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(
          res,
          200,
          await withSource(() => finance.removeReceipt(payload))
        );
        return;
      },
    },
    {
      // Every method matches; other than GET and POST it answers 405. Keep
      // this after the receipt routes.
      path: (pathname) => /^\/api\/cms\/finance(?:\/|$)/.test(pathname),
      handler: async ({ req, res, url }) => {
        res.setHeader('Cache-Control', 'no-store');
        const payload =
          req.method === 'POST'
            ? parseJsonObject(await getRequestBody(req))
            : {};
        if (!['GET', 'POST'].includes(/** @type {string} */ (req.method)))
          throw new ContentError('Method not allowed', 405);
        sendJson(
          res,
          200,
          await withSource(() => finance.handle(url, req.method, payload))
        );
        return;
      },
    },
  ];
}
