// @ts-check
/** @import { RouteServices } from './route-services' */
import { ContentError } from '../content/content-store.mjs';
import { parseJsonBody, parseJsonObject } from './json-body.mjs';
import { PASS } from './route-table.mjs';

/**
 * Workspace Git routes: status, local commits, remote plans and setup,
 * restoring a note from a commit, and diffs.
 *
 * @param {Pick<RouteServices, 'git' | 'gitRestore' | 'withSource' | 'detail' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createGitRoutes({
  git,
  gitRestore,
  withSource,
  detail,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/git/status',
      handler: async ({ res }) => {
        sendJson(res, 200, {
          ...(await git.status()),
          pending: await git.pendingCommits(),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/prepare',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, await git.prepareCommit(payload.paths));
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/git/remote/plans',
      handler: async ({ res, url }) => {
        sendJson(res, 200, {
          plans: await git.remotePlans({
            includeCancelled: url.searchParams.get('includeCancelled') === '1',
          }),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/prepare',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, await git.prepareRemote(payload.operation, payload));
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/check',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.checkRemotePlan(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/fetch',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.applyRemoteFetch(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/recover-fetch',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.recoverRemoteFetch(
            parseJsonObject(await getRequestBody(req))
          )
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/push',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.applyRemotePush(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/recover-push',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.recoverRemotePush(
            parseJsonObject(await getRequestBody(req))
          )
        );
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) => pathname.startsWith('/api/cms/git/remote/'),
      handler: async ({ req, res, url }) => {
        const action = url.pathname.slice('/api/cms/git/remote/'.length);
        // The handlers take different request bodies; each checks its own.
        const handlers = new Map(
          /** @type {[string, (input: any) => Promise<unknown>][]} */ ([
            ['setup-preview', git.prepareRemoteSetup],
            ['setup', git.applyRemoteSetup],
            ['upstream-preview', git.prepareRemoteUpstream],
            ['upstream', git.applyRemoteUpstream],
            ['create-branch', git.applyRemoteCreateBranch],
          ])
        );
        const handler = handlers.get(action);
        if (handler) {
          const payload = parseJsonBody(await getRequestBody(req));
          if (!payload || typeof payload !== 'object' || Array.isArray(payload))
            throw new ContentError('無效的 Git 設定要求。', 400);
          sendJson(res, 200, await handler(payload));
          return;
        }
        return PASS;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/pull',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.applyRemotePull(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/recover-pull',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.recoverRemotePull(
            parseJsonObject(await getRequestBody(req))
          )
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/review-push',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.reviewRemotePush(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) =>
        [
          '/api/cms/git/remote/cleanup-preview',
          '/api/cms/git/remote/cleanup',
        ].includes(pathname),
      handler: async ({ req, res, url }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(
          res,
          200,
          await (url.pathname.endsWith('/cleanup-preview')
            ? git.prepareRemoteCleanup(payload)
            : git.applyRemoteCleanup(payload))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/remote/cancel',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.cancelRemotePlan(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/restore/prepare',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await gitRestore.prepare(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/restore/apply',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(() => gitRestore.apply(payload));
        sendJson(res, 200, { ...result, post: detail(result.post) });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/apply',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.applyCommit(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/recover',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.recoverCommit(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/git/dismiss',
      handler: async ({ req, res }) => {
        sendJson(
          res,
          200,
          await git.dismissCommit(parseJsonObject(await getRequestBody(req)))
        );
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/git/file',
      handler: async ({ res, url }) => {
        const value = url.searchParams.get('file');
        sendJson(res, 200, {
          ...(await git.diff(value)),
          ...(await git.history(value)),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/git/commit',
      handler: async ({ res, url }) => {
        sendJson(
          res,
          200,
          await git.commitDiff(
            url.searchParams.get('file'),
            url.searchParams.get('id')
          )
        );
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/git/page',
      handler: async ({ res, url }) => {
        const value = await git.pagePath(
          url.searchParams.get('path'),
          url.searchParams.get('id')
        );
        sendJson(res, 200, {
          ...(await git.diff(value)),
          ...(await git.history(value)),
        });
        return;
      },
    },
  ];
}
