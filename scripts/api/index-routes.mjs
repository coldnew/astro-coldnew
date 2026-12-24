// @ts-check
/** @import { RouteServices } from './route-services' */
import { ContentError } from '../content/content-store.mjs';
import { toggleTaskLine } from '../content/task-toggle.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Page index routes: open tasks across pages, toggling one task, and the
 * indexed facts of one page.
 *
 * @param {Pick<RouteServices, 'workspaces' | 'pageIndex' | 'store' | 'savePost' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createIndexRoutes({
  workspaces,
  pageIndex,
  store,
  savePost,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/index/tasks',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        if (workspaceId) await workspaces.require(workspaceId);
        sendJson(res, 200, {
          tasks: await pageIndex.tasks({
            workspaceId,
            includeDone: url.searchParams.get('done') === '1',
          }),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/index/task',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (payload.revision && payload.revision !== page.revision)
          throw new ContentError('頁面已變更，請重新整理', 409);
        sendJson(res, 200, {
          post: await savePost({
            path: page.path,
            revision: page.revision,
            frontmatter: {},
            markdown: toggleTaskLine(
              page.markdown,
              Number(payload.line),
              payload.checked === true,
              String(payload.text ?? '')
            ),
          }),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/index/page',
      handler: async ({ res, url }) => {
        const facts = await pageIndex.page(url.searchParams.get('id') ?? '');
        if (!facts) throw new ContentError('Document not found', 404);
        sendJson(res, 200, facts);
        return;
      },
    },
  ];
}
