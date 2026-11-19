// @ts-check
/** @import { RouteServices } from './route-services' */
import { parseJsonObject } from './json-body.mjs';

/**
 * Page tree move: places a page before, after or inside another page, or at
 * the workspace root.
 *
 * @param {Pick<RouteServices, 'store' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createMoveRoutes({ store, getRequestBody, sendJson }) {
  return [
    {
      method: 'POST',
      path: '/api/cms/move',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, { post: await store.move(payload) });
        return;
      },
    },
  ];
}
