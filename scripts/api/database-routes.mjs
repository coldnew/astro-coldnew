// @ts-check
/** @import { RouteServices } from './route-services' */
import { ContentError } from '../content/content-store.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Database routes: reading a database, CSV export, creating one, and the
 * row, cell, schema, import and review writes.
 *
 * @param {Pick<RouteServices, 'databases' | 'workspaces' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createDatabaseRoutes({
  databases,
  workspaces,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/database',
      handler: async ({ res, url }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(
          res,
          200,
          await databases.get(url.searchParams.get('id') ?? '')
        );
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/database/csv',
      handler: async ({ res, url }) => {
        const { title, csv } = await databases.exportCsv(
          url.searchParams.get('id') ?? '',
          url.searchParams.get('view') ?? ''
        );
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${title}.csv`)}`,
        });
        res.end(csv);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/database',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendJson(res, 201, { post: await databases.create(payload) });
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) => pathname.startsWith('/api/cms/database/'),
      handler: async ({ req, res, url }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const action = url.pathname.slice('/api/cms/database/'.length);
        const result =
          action === 'row'
            ? await databases.addRow(payload.id, payload)
            : action === 'cell'
              ? await databases.setCell(payload)
              : action === 'schema'
                ? await databases.changeSchema(payload.id, payload.action ?? {})
                : action === 'import'
                  ? await databases.importCsv(payload.id, payload.csv)
                  : action === 'review'
                    ? await databases.reviewOperation(
                        payload.id,
                        payload.operationId
                      )
                    : null;
        if (!result) throw new ContentError('Not found', 404);
        sendJson(res, 200, { post: result });
        return;
      },
    },
  ];
}
