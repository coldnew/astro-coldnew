// @ts-check
/** @import { ErrorWithCode, RouteServices } from './route-services' */
import { resolveAiContext } from '../ai/ai-context.mjs';
import { requestAiProfile, withAiProfile } from '../ai/ai-profile.mjs';
import { generatePageSummary } from '../ai/ai-summary.mjs';
import { suggestPageTags } from '../ai/ai-tags.mjs';
import { HTML_SANDBOX_CSP } from '../content/attachment-types.mjs';
import {
  parseTransactions,
  readReceipt,
  suggestCategories,
} from '../finance/finance-parse.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * AI routes: the server settings, one-shot generation (ai, ai/test,
 * ai/twitter, ai/summary, ai/tags, ai/models), the inline AI stream, and
 * archify diagrams with their repository cache.
 *
 * @param {Pick<RouteServices, 'ai' | 'agent' | 'store' | 'workspaces' | 'twitter' | 'diagramTools' | 'diagramStore' | 'repoCache' | 'placeDiagram' | 'regeneratePayload' | 'withSource' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createAiRoutes({
  ai,
  agent,
  store,
  workspaces,
  twitter,
  diagramTools,
  diagramStore,
  repoCache,
  placeDiagram,
  regeneratePayload,
  withSource,
  getRequestBody,
  sendJson,
}) {
  /**
   * Runs an AI request with its workspace's model and instructions.
   * @template T
   * @param {Record<string, unknown>} request
   * @param {() => Promise<T>} run
   */
  const inWorkspace = async (request, run) =>
    withAiProfile(await requestAiProfile(workspaces, store, request), run);
  return [
    {
      method: 'GET',
      path: '/api/cms/settings',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await ai.settings());
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/settings',
      handler: async ({ req, res }) => {
        res.setHeader('Cache-Control', 'no-store');
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, await withSource(() => ai.save(payload)));
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/ai/archify',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        const found = await diagramTools.archify();
        sendJson(
          res,
          200,
          found.found
            ? {
                found: true,
                path: found.path,
                version: found.version,
                source: found.source,
              }
            : { found: false }
        );
        return;
      },
    },
    // A pending diagram's HTML, sandboxed like every HTML attachment.
    {
      method: 'GET',
      path: '/api/cms/ai/diagram',
      handler: async ({ res, url }) => {
        const pending = await diagramStore.get(url.searchParams.get('id'));
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', HTML_SANDBOX_CSP);
        res.setHeader('Cache-Control', 'no-store');
        res.end(pending.html);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/ai/diagram/save',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const placed = await placeDiagram(payload.id, payload.path);
        sendJson(res, 200, { mdx: placed.mdx, props: placed.props });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/ai/repo-cache',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await repoCache.info());
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/ai/repo-cache/clear',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await repoCache.clear());
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/ai/tags',
      handler: async ({ req, res }) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          const payload = parseJsonObject(await getRequestBody(req));
          sendJson(
            res,
            200,
            await inWorkspace(payload, () =>
              suggestPageTags(
                /** @param {Record<string, unknown>} tagPayload @param {AbortSignal} [signal] */
                (tagPayload, signal) =>
                  ai.generate({ ...tagPayload, tier: 'fast' }, signal),
                payload,
                controller.signal
              )
            )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
    {
      // FIN-AI01/02: a sentence or a receipt photo → draft transactions;
      // nothing is written here.
      method: 'POST',
      path: (pathname) =>
        pathname === '/api/cms/ai/finance-parse' ||
        pathname === '/api/cms/ai/finance-receipt' ||
        pathname === '/api/cms/ai/finance-categorize',
      handler: async ({ req, res, url }) => {
        res.setHeader('Cache-Control', 'no-store');
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        try {
          const payload = parseJsonObject(await getRequestBody(req));
          sendJson(
            res,
            200,
            // Only the finance model (local, set in 設定 → AI): never the
            // notes endpoint or a workspace's model.
            await (url.pathname.endsWith('/finance-receipt')
              ? readReceipt
              : url.pathname.endsWith('/finance-categorize')
                ? suggestCategories
                : parseTransactions)(
              /** @param {Record<string, unknown>} request @param {AbortSignal} [signal] */
              (request, signal) =>
                ai.generate({ ...request, use: 'finance' }, signal),
              payload,
              controller.signal
            )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/ai/summary',
      handler: async ({ req, res }) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          const payload = parseJsonObject(await getRequestBody(req));
          sendJson(
            res,
            200,
            await inWorkspace(payload, () =>
              generatePageSummary(
                store,
                /** @param {Record<string, unknown>} summaryPayload @param {AbortSignal} [signal] */
                (summaryPayload, signal) =>
                  ai.generate({ ...summaryPayload, tier: 'fast' }, signal),
                payload,
                controller.signal
              )
            )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
    // Inline AI: a read-only agent answer streamed as SSE for the editor's preview.
    {
      method: 'POST',
      path: '/api/cms/ai/inline',
      handler: async ({ req, res }) => {
        let payload = parseJsonObject(await getRequestBody(req), {
          empty: '{}',
        });
        // The page asked about, before a regeneration rewrites the payload.
        const about = {
          workspaceId: payload.workspaceId,
          pageId: payload.pageId,
          path: /** @type {{ path?: unknown } | undefined} */ (
            payload.regenerate
          )?.path,
        };
        if (payload.regenerate)
          payload = await regeneratePayload(payload.regenerate);
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
        });
        const emit = (/** @type {unknown} */ event) => {
          if (!res.writableEnded)
            res.write(`data: ${JSON.stringify(event)}\n\n`);
        };
        try {
          const result = await inWorkspace(about, () =>
            agent.inline(payload, controller.signal, emit)
          );
          emit({ type: 'done', ...result });
        } catch (error) {
          emit({
            type: 'error',
            error: error instanceof Error ? error.message : String(error),
            code: /** @type {ErrorWithCode | undefined} */ (error)?.code,
          });
        } finally {
          res.off('close', cancel);
          if (!res.writableEnded) res.end();
        }
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) =>
        ['/api/cms/ai', '/api/cms/ai/test', '/api/cms/ai/twitter'].includes(
          pathname
        ),
      handler: async ({ req, res, url }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(
            res,
            200,
            url.pathname.endsWith('/twitter')
              ? await twitter.importPost(payload, controller.signal)
              : await ai.generate(
                  url.pathname.endsWith('/test')
                    ? payload
                    : await resolveAiContext(store, payload),
                  controller.signal,
                  url.pathname.endsWith('/test')
                )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/ai/models',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(res, 200, await ai.listModels(payload, controller.signal));
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
  ];
}
