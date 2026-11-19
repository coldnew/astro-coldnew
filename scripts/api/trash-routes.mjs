// @ts-check
/** @import { RouteServices } from './route-services' */
import { parseJsonObject } from './json-body.mjs';

/**
 * Trash routes: reviewing what a move or purge affects, unfinished
 * operation recovery, moving to and restoring from the trash, permanent
 * deletion and emptying a workspace's trash.
 *
 * @param {Pick<RouteServices, 'workspaces' | 'trashReview' | 'trashOperations' | 'sendTrashResult' | 'withSource' | 'detail' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createTrashRoutes({
  workspaces,
  trashReview,
  trashOperations,
  sendTrashResult,
  withSource,
  detail,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/trash/review',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const review = await trashReview.prepare(payload);
        for (const group of review.groups)
          await workspaces.require(group.target.workspaceId);
        sendJson(res, 200, { review });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/trash/recovery',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace');
        await workspaces.require(workspaceId);
        sendJson(res, 200, { items: await trashOperations.list(workspaceId) });
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) =>
        [
          '/api/cms/trash/recovery/retry',
          '/api/cms/trash/recovery/dismiss',
        ].includes(pathname),
      handler: async ({ req, res, url }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const result = url.pathname.endsWith('/retry')
          ? await withSource(() => trashOperations.retry(payload))
          : await withSource(() => trashOperations.dismiss(payload));
        sendJson(res, result.ok ? 200 : 409, result);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/trash',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(() => trashOperations.move(payload));
        sendTrashResult(res, { ...result, post: detail(result.post) });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/restore',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(() => trashOperations.restore(payload));
        sendJson(res, result.ok ? 200 : 409, {
          ...result,
          ...(result.post ? { post: detail(result.post) } : {}),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/purge',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(() => trashOperations.purge(payload));
        sendTrashResult(res, {
          ok: result.ok,
          purged: result.purgedIds.length,
          results: [result],
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/trash/empty',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendTrashResult(
          res,
          await withSource(() => trashOperations.empty(payload))
        );
        return;
      },
    },
  ];
}
