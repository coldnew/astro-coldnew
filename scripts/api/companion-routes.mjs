// @ts-check
import path from 'node:path';
import { createCompanion } from '../ai/companion.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * 陪伴's API: its state, and one thing said at a time.
 * @param {{
 *   ai: { settings: () => Promise<any>, generate: (request: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }> },
 *   BLOG_DIR: string,
 *   getRequestBody: (req: import('node:http').IncomingMessage) => Promise<string>,
 *   sendJson: (res: import('node:http').ServerResponse, status: number, body: unknown) => void,
 * }} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createCompanionRoutes({
  ai,
  BLOG_DIR,
  getRequestBody,
  sendJson,
}) {
  const companion = createCompanion({
    // Beside pages/ and chats/: workspace/companion.
    root: path.join(path.dirname(BLOG_DIR), 'companion'),
    generate: (request, signal) => ai.generate(request, signal),
  });
  return [
    {
      method: 'GET',
      path: '/api/companion',
      handler: async ({ res }) => {
        const settings = await ai.settings();
        sendJson(res, 200, {
          ready: Boolean(settings.financeEndpoint && settings.financeModel),
          name: await companion.name(),
          chat: await companion.latest(),
          memories: (await companion.memory()).length,
        });
      },
    },
    {
      method: 'POST',
      path: '/api/companion/say',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        try {
          sendJson(res, 200, await companion.say(payload, controller.signal));
        } finally {
          res.off('close', cancel);
        }
      },
    },
  ];
}
