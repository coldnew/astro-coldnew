// @ts-check
/** @import { WorkspaceChange } from '../note-deltas.mjs' */
/** @import { EventStream, RouteServices } from './route-services' */
import { randomUUID } from 'node:crypto';
import { ContentError } from '../content-store.mjs';

/**
 * Live routes: presence heartbeats, the per-page presence stream and the
 * per-tab event stream. `streams` and `eventStreams` are the API's own
 * collections, shared with `closeEvents`, so closing the API still ends
 * every stream opened here.
 *
 * @param {Pick<RouteServices, 'store' | 'presence' | 'watcher' | 'deltas' | 'streams' | 'eventStreams' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createStreamRoutes({
  store,
  presence,
  watcher,
  deltas,
  streams,
  eventStreams,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/presence',
      handler: async ({ req, res }) => {
        const payload = JSON.parse(await getRequestBody(req));
        const pages = await store.list();
        if (
          !pages.some((page) => page.id === payload?.pageId && !page.deletedAt)
        )
          throw new ContentError('找不到這篇筆記。', 404);
        const { streamId, ...beat } = payload;
        const result = presence.heartbeat(beat);
        // Presence for this page travels on the tab's own event stream.
        const stream =
          typeof streamId === 'string' ? eventStreams.get(streamId) : undefined;
        if (stream) {
          const closing = beat.state === 'closed';
          if (
            closing
              ? stream.pageId === beat.pageId
              : stream.pageId !== beat.pageId
          ) {
            stream.unsubscribe?.();
            stream.unsubscribe = undefined;
            stream.pageId = null;
          }
          if (!closing && !stream.unsubscribe)
            try {
              stream.unsubscribe = presence.subscribe(
                beat.pageId,
                (/** @type {unknown} */ snapshot) =>
                  stream.res.write(
                    `event: presence\ndata: ${JSON.stringify(snapshot)}\n\n`
                  )
              );
              stream.pageId = beat.pageId;
            } catch {
              // Too many watchers: the heartbeat still counts; no live list.
            }
        }
        sendJson(res, 200, result);
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/presence/events',
      handler: async ({ res, url }) => {
        const pageId = url.searchParams.get('pageId');
        if (
          !(await store.list()).some(
            (page) => page.id === pageId && !page.deletedAt
          )
        )
          throw new ContentError('找不到這篇筆記。', 404);
        let initial;
        const unsubscribe = presence.subscribe(
          pageId,
          (/** @type {unknown} */ snapshot) => {
            const event = `event: presence\ndata: ${JSON.stringify(snapshot)}\n\n`;
            if (res.headersSent) res.write(event);
            else initial = event;
          }
        );
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`retry: 3000\n\n${initial}`);
        const ping = setInterval(() => res.write(': ping\n\n'), 25000);
        streams.add(res);
        res.on('close', () => {
          clearInterval(ping);
          unsubscribe();
          streams.delete(res);
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/events',
      handler: async ({ res }) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        const streamId = randomUUID();
        /** @type {EventStream} */
        const stream = { res, pageId: null, unsubscribe: undefined };
        eventStreams.set(streamId, stream);
        res.write(
          `retry: 3000\n\nevent: hello\ndata: ${JSON.stringify({ streamId })}\n\n`
        );
        const unsubscribe = watcher.subscribe(
          (/** @type {WorkspaceChange[]} */ changes) =>
            res.write(
              `event: change\ndata: ${JSON.stringify(deltas.forStream(changes, stream.pageId))}\n\n`
            )
        );
        const ping = setInterval(() => res.write(': ping\n\n'), 25000);
        streams.add(res);
        res.on('close', () => {
          clearInterval(ping);
          unsubscribe();
          stream.unsubscribe?.();
          eventStreams.delete(streamId);
          streams.delete(res);
        });
        return;
      },
    },
  ];
}
