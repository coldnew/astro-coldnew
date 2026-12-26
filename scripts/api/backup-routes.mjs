// @ts-check
import { parseJsonObject } from './json-body.mjs';

/**
 * Workspace backup routes: the schedule in Settings, the backups made so far
 * and running one now.
 *
 * @param {{
 *   backups: ReturnType<typeof import('../workspace/backup-schedule.mjs').createBackupService>,
 *   getRequestBody: (req: import('node:http').IncomingMessage) => Promise<string>,
 *   sendJson: (res: import('node:http').ServerResponse, status: number, body: unknown) => void,
 * }} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createBackupRoutes({ backups, getRequestBody, sendJson }) {
  return [
    {
      method: 'GET',
      path: '/api/cms/backup',
      handler: async ({ res }) => {
        sendJson(res, 200, await backups.status());
      },
    },
    {
      method: 'PUT',
      path: '/api/cms/backup',
      handler: async ({ req, res }) => {
        const body = parseJsonObject(await getRequestBody(req));
        await backups.save(body);
        sendJson(res, 200, await backups.status());
      },
    },
    {
      method: 'POST',
      path: '/api/cms/backup/run',
      // A backup takes a minute or more: answer now, the page polls status.
      handler: async ({ res }) => {
        void backups.runNow().catch(() => {});
        sendJson(res, 202, await backups.status());
      },
    },
  ];
}
