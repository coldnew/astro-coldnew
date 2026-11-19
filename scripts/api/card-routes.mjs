// @ts-check
/** @import { RouteServices } from './route-services' */
import { parseJsonObject } from './json-body.mjs';

/**
 * Link card routes: bookmark and GitHub repository previews, and the card
 * file cache report, settings and sweep.
 *
 * @param {Pick<RouteServices, 'bookmarks' | 'github' | 'cardCache' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createCardRoutes({
  bookmarks,
  github,
  cardCache,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/bookmark',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, { bookmark: await bookmarks.preview(payload.url) });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/github',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, await github.preview(payload.url));
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/card-cache',
      handler: async ({ res }) => {
        sendJson(res, 200, await cardCache.report());
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/card-cache',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, await cardCache.configure(payload));
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/card-cache/sweep',
      handler: async ({ res }) => {
        sendJson(res, 200, await cardCache.sweep());
        return;
      },
    },
  ];
}
