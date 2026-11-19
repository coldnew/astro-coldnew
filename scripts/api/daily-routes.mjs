// @ts-check
/** @import { RouteServices } from './route-services' */
import { parseJsonObject } from './json-body.mjs';

/**
 * Quick capture routes: adding to the workspace inbox, opening a daily
 * note and listing the daily notes of a month.
 *
 * @param {Pick<RouteServices, 'workspaces' | 'inbox' | 'daily' | 'detail' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createDailyRoutes({
  workspaces,
  inbox,
  daily,
  detail,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/inbox',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendJson(res, 200, {
          post: await inbox.add(payload.workspaceId, payload.text),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/daily',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const { page, created } = await daily.open(
          payload.workspaceId,
          String(payload.day ?? '')
        );
        sendJson(res, created ? 201 : 200, { post: detail(page), created });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/daily/month',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, {
          days: await daily.month(
            workspaceId,
            url.searchParams.get('month') ?? ''
          ),
        });
        return;
      },
    },
  ];
}
