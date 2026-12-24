// @ts-check
/** @import { RouteServices } from './route-services' */
import { ContentError } from '../content/content-store.mjs';
import { backlinks, excerpt } from '../content/page-backlinks.mjs';
import {
  findTitleMentions,
  linkMention,
} from '../content/unlinked-mentions.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Note history and link routes: listing, reading and restoring
 * checkpoints, unlinked mentions and linking one, and backlinks.
 *
 * @param {Pick<RouteServices, 'store' | 'history' | 'checkpoint' | 'linkRenames' | 'pageIndex' | 'backlinkCache' | 'savePost' | 'detail' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createLinkRoutes({
  store,
  history,
  checkpoint,
  linkRenames,
  pageIndex,
  backlinkCache,
  savePost,
  detail,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/history',
      handler: async ({ res, url }) => {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(res, 200, { versions: await history.list(page.id) });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/history/version',
      handler: async ({ res, url }) => {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(res, 200, {
          version: await history.read(page.id, url.searchParams.get('id')),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/history/restore',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (page.revision !== payload.revision)
          throw new ContentError('Note changed. Reload before restoring.', 409);
        const version = await history.read(page.id, payload.id);
        // The current text is kept as a checkpoint, so restoring is undoable.
        await checkpoint(page, { force: true });
        const title =
          typeof version.frontmatter.title === 'string'
            ? version.frontmatter.title
            : page.frontmatter.title;
        const result = await linkRenames.save(
          {
            path: page.path,
            revision: page.revision,
            frontmatter: { title },
            markdown: version.markdown,
          },
          page
        );
        sendJson(res, 200, { post: detail(result.post) });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/mentions',
      handler: async ({ res, url }) => {
        // Pages that name this page without linking to it.
        const target = await store.read(url.searchParams.get('path'));
        const linked = new Set(await pageIndex.linksTo(target.id));
        const title = String(target.frontmatter.title ?? '').trim();
        const mentions = [];
        if (title && title !== '未命名筆記')
          for (const page of await store.list()) {
            if (page.deletedAt || page.id === target.id || linked.has(page.id))
              continue;
            const format = page.path.endsWith('.md') ? 'md' : 'mdx';
            const [first] = findTitleMentions(page.markdown, title, format);
            if (!first) continue;
            const line = page.markdown.lastIndexOf('\n', first.offset) + 1;
            const end = page.markdown.indexOf('\n', first.offset);
            mentions.push({
              id: page.id,
              title: page.title,
              path: page.path,
              revision: page.revision,
              workspaceId: page.workspaceId,
              offset: first.offset,
              text: first.text,
              excerpt: excerpt(
                page.markdown.slice(line, end < 0 ? undefined : end).trim(),
                first.text
              ),
            });
          }
        sendJson(res, 200, {
          targetId: target.id,
          mentions: mentions.slice(0, 50),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/mentions/link',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (payload.revision !== page.revision)
          throw new ContentError('頁面已變更，請重新整理', 409);
        sendJson(res, 200, {
          post: await savePost({
            path: page.path,
            revision: page.revision,
            frontmatter: {},
            markdown: linkMention(
              page.markdown,
              Number(payload.offset),
              String(payload.text ?? ''),
              String(payload.targetId ?? ''),
              page.path.endsWith('.md') ? 'md' : 'mdx'
            ),
          }),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/backlinks',
      handler: async ({ res, url }) => {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(
          res,
          200,
          backlinks(page.id, await store.list(), backlinkCache)
        );
        return;
      },
    },
  ];
}
