/**
 * Page tree move: places a page before, after or inside another page, or at
 * the workspace root.
 *
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createMoveRoutes({ store, getRequestBody, sendJson }) {
  return [
    {
      method: 'POST',
      path: '/api/cms/move',
      handler: async ({ req, res }) => {
        const payload = JSON.parse(await getRequestBody(req));
        sendJson(res, 200, { post: await store.move(payload) });
        return;
      },
    },
  ];
}
