// @ts-check
/** @import { RouteServices } from './route-services' */
import { createHash, timingSafeEqual } from 'node:crypto';
import { searchPages } from '../../src/components/cms/quick-search.ts';
import { ContentError } from '../content/content-store.mjs';
import { exportNotes } from '../content/note-export.mjs';
import { noteTimingHeader, timeNoteSave } from '../lib/note-timing.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Page reads: the page list (with publication state) and one page by id or
 * path. Dispatched ahead of the Git routes, where their `if` blocks stood.
 *
 * @param {Pick<RouteServices, 'workspaces' | 'store' | 'walkPosts' | 'readPost' | 'sendJson' | 'BLOG_DIR'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createPageReadRoutes({
  workspaces,
  store,
  walkPosts,
  readPost,
  sendJson,
  BLOG_DIR,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/export',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') || '';
        await workspaces.require(workspaceId);
        const result = await exportNotes({
          store,
          root: BLOG_DIR,
          workspaceId,
          pageId: url.searchParams.get('page') || undefined,
          format: url.searchParams.get('format') || 'zip',
          stream: true,
        });
        res.statusCode = 200;
        res.setHeader('Content-Type', result.contentType);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${result.name.replace(/[^a-zA-Z0-9._-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(result.name)}`
        );
        res.setHeader('Cache-Control', 'no-store');
        if (typeof result.stream === 'function') {
          try {
            await result.stream(res);
          } catch (error) {
            if (res.headersSent) {
              res.destroy();
              return;
            }
            throw error;
          }
        } else res.end(result.bytes);
      },
    },
    {
      method: 'GET',
      path: '/api/cms/posts',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace');
        if (workspaceId) await workspaces.require(workspaceId);
        const id = url.searchParams.get('id');
        const omitAt = url.searchParams.get('omitMarkdownAt');
        // The app lists metadata only (`markdown=0`) and searches page text
        // through /api/cms/search; agents and MCP still get every body.
        const withMarkdown = url.searchParams.get('markdown') !== '0';
        sendJson(res, 200, {
          posts: (await walkPosts())
            .filter(
              (post) =>
                (!workspaceId || post.workspaceId === workspaceId) &&
                (!id || post.id === id)
            )
            .map((post) => {
              if (!withMarkdown || (id && omitAt === post.revision)) {
                const { markdown: _markdown, ...metadata } = post;
                return metadata;
              }
              return post;
            }),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/search',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') || '';
        if (workspaceId) await workspaces.require(workspaceId);
        const query = (url.searchParams.get('q') ?? '').slice(0, 200);
        // Deleted pages stay: the sidebar searches the trash too, while the
        // ranked search skips them itself.
        const pages = (await walkPosts()).filter(
          (post) => !workspaceId || post.workspaceId === workspaceId
        );
        // The sidebar filter: pages whose text contains the whole query.
        if (url.searchParams.get('mode') === 'contains') {
          const needle = query.trim().toLowerCase();
          sendJson(res, 200, {
            ids: needle
              ? pages
                  .filter((post) =>
                    String(post.markdown ?? '')
                      .toLowerCase()
                      .includes(needle)
                  )
                  .map((post) => post.id)
              : [],
          });
          return;
        }
        // The quick switcher: ranked like the client, with body snippets.
        const results = searchPages(
          pages.map((post) => ({
            ...post,
            markdown: String(post.markdown ?? ''),
            modifiedAt: String(post.modifiedAt ?? ''),
          })),
          query,
          {
            includeCode: url.searchParams.get('code') === '1',
            limit: Math.min(Number(url.searchParams.get('limit')) || 50, 200),
            preferWorkspace: url.searchParams.get('prefer') || undefined,
          }
        );
        sendJson(res, 200, {
          results: results.map(({ page, score, snippet }) => ({
            id: page.id,
            workspaceId: page.workspaceId,
            score,
            ...(snippet ? { snippet } : {}),
          })),
        });
      },
    },
    {
      method: 'GET',
      path: '/api/cms/post',
      handler: async ({ res, url }) => {
        const id = url.searchParams.get('id');
        if (id) {
          const matches = (await store.list()).filter((post) => post.id === id);
          if (!matches.length)
            throw new ContentError('找不到這篇筆記，可能已永久刪除。', 404);
          if (matches.length !== 1)
            throw new ContentError('筆記識別碼重複，請先檢查檔案。', 409);
          const post = await readPost(matches[0].path);
          if (post.id !== id)
            throw new ContentError('筆記位置已變更，請重新讀取。', 409);
          sendJson(res, 200, { post });
          return;
        }
        const postPath = url.searchParams.get('path');
        if (!postPath) {
          sendJson(res, 400, { error: 'Missing path query parameter' });
          return;
        }
        sendJson(res, 200, { post: await readPost(postPath) });
        return;
      },
    },
  ];
}

/**
 * Page writes: pending link-title renames and their review, the reliable
 * save, and saving a page with or without a request receipt. Dispatched
 * after the Git routes, where their `if` blocks stood.
 *
 * @param {Pick<RouteServices, 'workspaces' | 'linkRenames' | 'reliableSave' | 'savePost' | 'detail' | 'getRequestBody' | 'sendJson'> & {
 *   agentToken?: string,
 *   store?: RouteServices['store'],
 *   aiCheckpoint?: RouteServices['aiCheckpoint'],
 *   withSource?: RouteServices['withSource'],
 * }} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createPageWriteRoutes({
  workspaces,
  linkRenames,
  reliableSave,
  savePost,
  detail,
  getRequestBody,
  sendJson,
  agentToken,
  store,
  aiCheckpoint,
  withSource,
}) {
  /**
   * The save receipt. With `confirm: 'digest-v1'` the note text is left out
   * and replaced by the SHA-256 of what was actually written; the client only
   * accepts it if that matches the text it sent, else it keeps its draft.
   * @param {{ requestId: string, post: any, replayed: boolean }} result
   * @param {unknown} confirm
   */
  const saveConfirmation = (result, confirm) => {
    const post = detail(result.post);
    if (confirm !== 'digest-v1' || typeof post.markdown !== 'string')
      return { ...result, post };
    const { markdown, ...rest } = post;
    return {
      ...result,
      post: rest,
      markdownDigest: createHash('sha256')
        .update(markdown, 'utf8')
        .digest('hex'),
    };
  };
  return [
    ...(agentToken && store && aiCheckpoint && withSource
      ? [
          {
            method: 'POST',
            path: '/api/cms/agent/save',
            handler: async (
              /** @type {import('./route-table.mjs').RouteContext} */ {
                req,
                res,
              }
            ) => {
              const expected = Buffer.from(`Bearer ${agentToken}`);
              const actual = Buffer.from(
                String(req.headers.authorization ?? '')
              );
              if (
                expected.length !== actual.length ||
                !timingSafeEqual(expected, actual)
              )
                throw new ContentError('Agent API 認證失敗', 403);
              const payload = parseJsonObject(await getRequestBody(req));
              if (payload.path && !payload.revision)
                throw new ContentError('修改筆記需要 revision', 400);
              if (payload.revision && !payload.path)
                throw new ContentError('修改筆記需要 path', 400);
              const receipt = await reliableSave.receipt(payload.requestId);
              let before = receipt?.agentBefore ?? null;
              if (payload.path && !receipt) {
                const page = await store.read(payload.path);
                if (page.revision !== payload.revision)
                  throw new ContentError('筆記已變更，請重新讀取後再修改', 409);
                if (page.frontmatter?.locked)
                  throw new ContentError('這篇筆記已鎖定，不能修改', 409);
                const checkpoint = await aiCheckpoint(page);
                before = typeof checkpoint === 'string' ? checkpoint : null;
              }
              const saved = await withSource(() =>
                reliableSave.execute(payload, { agentBefore: before })
              );
              sendJson(res, 200, { post: detail(saved.post), before });
              return;
            },
          },
        ]
      : []),
    {
      method: 'GET',
      path: '/api/cms/link-renames',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace');
        await workspaces.require(workspaceId);
        sendJson(res, 200, { items: await linkRenames.list(workspaceId) });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/link-renames/review',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const pending = await linkRenames.list(payload.workspaceId);
        if (
          !pending.some(
            (item) => item.id === payload.id && item.ownerId === payload.pageId
          )
        )
          throw new ContentError(
            '待核對紀錄已變更或不屬於此工作區，請重新讀取。',
            409
          );
        sendJson(
          res,
          200,
          await linkRenames.review(payload.pageId, payload.id)
        );
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/save',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const { value: result, durations } = await timeNoteSave(() =>
          reliableSave.execute(payload)
        );
        res.setHeader('Server-Timing', noteTimingHeader(durations));
        sendJson(res, 200, saveConfirmation(result, payload.confirm));
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/post',
      handler: async ({ req, res }) => {
        const body = await getRequestBody(req);
        const payload = parseJsonObject(body, { empty: '{}' });
        if (payload.requestId !== undefined) {
          const result = await reliableSave.execute(payload);
          sendJson(res, 200, saveConfirmation(result, payload.confirm));
        } else sendJson(res, 200, { post: await savePost(payload) });
        // Content watchers update public previews without reloading the workspace.
        return;
      },
    },
  ];
}
