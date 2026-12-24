// @ts-check
/** @import { RouteServices } from './route-services' */
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { articleSummaryDetails } from '../../src/lib/article-content.ts';
import { summaryFreshness } from '../../src/lib/page-notes.mjs';
import {
  HTML_SANDBOX_CSP,
  INLINE,
  MIME_TYPES,
  sandboxed,
} from '../content/attachment-types.mjs';
import { ContentError } from '../content/content-store.mjs';
import { snapshotDatabaseViews } from '../content/database-snapshot.mjs';
import {
  pageLinks,
  projectMetadata,
  publishedAssetPath,
  rewritePublishedAssets,
} from '../publish/publication-store.mjs';
import { seriesPlace, withSeries } from '../publish/series.mjs';
import { parseJsonObject } from './json-body.mjs';
import { PASS } from './route-table.mjs';

/** The note's address in the notes app, so a preview opened in place can return to it. */
const notesUrl = (
  /** @type {{ workspaceId: string; path: string } | undefined} */ page
) =>
  page &&
  `/notes?workspace=${encodeURIComponent(page.workspaceId)}&path=${encodeURIComponent(page.path)}`;

/**
 * The summary a publish of the saved note would project. Dispatched on its
 * own, ahead of the other publication routes, where its `if` block stood.
 *
 * @param {Pick<RouteServices, 'store' | 'publications' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createPublicationPreviewRoutes({
  store,
  publications,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/publication-preview',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const page = await store.read(payload.path);
        if (page.revision !== payload.revision)
          throw new ContentError('請先儲存最新文章再預覽發布內容', 409);
        const state = await publications.status(page);
        const metadata = projectMetadata(
          page,
          withSeries(
            seriesPlace(await store.list(), page),
            payload.settings ?? {},
            state.publication?.metadata ?? {},
            page.frontmatter
          ),
          state.publication?.metadata ?? {}
        );
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, {
          summary: articleSummaryDetails(metadata, page.markdown),
        });
        return;
      },
    },
  ];
}

/**
 * Publication routes: status, publish and unpublish, deployment, the
 * snapshot preview and its attachments, offline copies, the private page
 * preview and the public link check.
 *
 * @param {Pick<RouteServices, 'store' | 'workspaces' | 'publications' | 'finance' | 'deployer' | 'autoCommit' | 'commitPublication' | 'renderPreview' | 'BLOG_DIR' | 'publicationsRoot' | 'detail' | 'withSource' | 'getRequestBody' | 'sendJson' | 'sendHtml'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createPublicationRoutes({
  store,
  workspaces,
  publications,
  finance,
  deployer,
  autoCommit,
  commitPublication,
  renderPreview,
  BLOG_DIR,
  publicationsRoot,
  detail,
  withSource,
  getRequestBody,
  sendJson,
  sendHtml,
}) {
  /** Public post date by snapshot digest; snapshots never change, so this only grows. */
  const publicDates = new Map();
  /** @param {any} entry */
  const publicDate = async (entry) => {
    if (!publicDates.has(entry.snapshot)) {
      const snap = await publications.snapshot(entry).catch(() => null);
      const date = snap?.metadata?.date;
      publicDates.set(entry.snapshot, date ? String(date) : '');
    }
    return publicDates.get(entry.snapshot) || undefined;
  };
  return [
    {
      method: 'GET',
      path: '/api/cms/publication',
      handler: async ({ res, url }) => {
        const page = await store.read(url.searchParams.get('path'));
        sendJson(res, 200, {
          ...(await publications.status(page)),
          series: seriesPlace(await store.list(), page),
        });
        return;
      },
    },
    {
      // Every published page at once, for the page list and header badges.
      method: 'GET',
      path: '/api/cms/publication-states',
      handler: async ({ res }) => {
        const manifest = await publications.manifest();
        const live = deployer ? await deployer.pages() : null;
        /** @type {Record<string, { state: string; url: string; publishedAt: string; date?: string }>} */
        const pages = {};
        for (const [pageId, entry] of Object.entries(manifest.entries ?? {}))
          pages[pageId] = {
            state: live?.[pageId] ?? 'published',
            url: entry.url,
            publishedAt: entry.publishedAt,
            // The date the public site shows, which can differ from the note's draft date.
            date: await publicDate(entry),
          };
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { deploys: Boolean(deployer), pages });
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) =>
        [
          '/api/cms/publish',
          '/api/cms/unpublish',
          '/api/cms/reinstate',
        ].includes(pathname),
      handler: async ({ req, res, url }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(async () => {
          const page = await store.read(payload.path);
          // The previous public version, unchanged: no note revision or summary check.
          if (url.pathname.endsWith('/reinstate')) {
            if (
              (await workspaces.require(page.workspaceId)).publication !==
              'blog'
            )
              throw new ContentError(
                'Move this page to the Blog workspace before publishing'
              );
            return await publications.reinstate(
              page.id,
              payload.publicationRevision
            );
          }
          if (
            !url.pathname.endsWith('/unpublish') &&
            page.revision !== payload.revision
          )
            throw new ContentError(
              'Note changed. Reload before publishing.',
              409
            );
          if (
            !url.pathname.endsWith('/unpublish') &&
            (await workspaces.require(page.workspaceId)).publication !== 'blog'
          )
            throw new ContentError(
              'Move this page to the Blog workspace before publishing'
            );
          if (
            !url.pathname.endsWith('/unpublish') &&
            typeof page.frontmatter.aiSummary === 'string' &&
            page.frontmatter.aiSummary.trim() &&
            summaryFreshness(
              page.markdown,
              page.frontmatter.aiSummary,
              page.frontmatter.aiSummarySource
            ) !== 'current'
          ) {
            throw new ContentError(
              '摘要來源未知或正文已變更，請先檢查並確認沿用摘要。',
              409
            );
          }
          return url.pathname.endsWith('/unpublish')
            ? await publications.withdraw(page.id, payload.publicationRevision)
            : await publications.publish(
                page,
                withSeries(
                  seriesPlace(await store.list(), page),
                  payload.settings || {},
                  (await publications.status(page)).publication?.metadata ?? {},
                  page.frontmatter
                ),
                payload.publicationRevision
              );
        });
        const unpublish = url.pathname.endsWith('/unpublish');
        const published = await store.read(payload.path).catch(() => null);
        const commit = autoCommit
          ? await commitPublication(
              unpublish ? null : published,
              unpublish ? 'unpublish' : 'publish',
              result?.publication?.metadata?.title ??
                published?.frontmatter?.title
            )
          : null;
        // Publishing means public: put this manifest on the site.
        const deployment = deployer ? await deployer.request() : null;
        sendJson(res, 200, { ...result, deployment, commit });
        return;
      },
    },
    {
      // Only a deploying server answers; other methods fall through, as
      // before, after the Cache-Control header is set.
      path: '/api/cms/deploy',
      handler: async ({ req, res, url }) => {
        if (!deployer) return PASS;
        res.setHeader('Cache-Control', 'no-store');
        if (req.method === 'GET') {
          sendJson(
            res,
            200,
            await deployer.status(url.searchParams.get('page') ?? undefined)
          );
          return;
        }
        if (req.method === 'POST') {
          sendJson(res, 200, await deployer.retry());
          return;
        }
        return PASS;
      },
    },
    {
      // Ask the public site which build it serves now.
      method: 'POST',
      path: '/api/cms/deploy-check',
      handler: async ({ res }) => {
        if (!deployer) return PASS;
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, await deployer.check());
      },
    },
    {
      method: 'GET',
      path: '/preview/publication',
      handler: async ({ res, url }) => {
        if (!renderPreview) return PASS;
        const hash = url.searchParams.get('snapshot');
        const saved = await publications.snapshot({ snapshot: hash });
        if (saved.pageId !== url.searchParams.get('page'))
          throw new ContentError('Snapshot page does not match', 404);
        const projected = rewritePublishedAssets(saved);
        const manifest = await publications.manifest();
        const links = Object.fromEntries(
          Object.entries(manifest.entries).map(([id, entry]) => [
            id,
            `/preview/publication?page=${encodeURIComponent(id)}&snapshot=${entry.snapshot}`,
          ])
        );
        const source = (await store.list()).find(
          (page) => page.id === saved.pageId
        );
        res.setHeader('Cache-Control', 'no-store');
        sendHtml(
          res,
          200,
          await renderPreview(
            {
              path: saved.sourcePath,
              markdown: projected.markdown,
              frontmatter: projected.metadata,
            },
            {
              root: BLOG_DIR,
              snapshot: { hash, links },
              back: notesUrl(source),
            }
          )
        );
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/publication-asset',
      handler: async ({ req, res, url }) => {
        const hash = url.searchParams.get('snapshot');
        const saved = await publications.snapshot({ snapshot: hash });
        const asset = saved.assets.find(
          (/** @type {{ digest: string, blob: string }} */ item) =>
            publishedAssetPath(item) === url.searchParams.get('asset')
        );
        if (!asset)
          throw new ContentError('Snapshot attachment not found', 404);
        const root = await realpath(publicationsRoot);
        const file = path.resolve(root, asset.blob);
        if (
          !file.startsWith(root + path.sep) ||
          (await realpath(file)) !== file
        )
          throw new ContentError('Invalid snapshot attachment', 403);
        const bytes = await readFile(file);
        if (createHash('sha256').update(bytes).digest('hex') !== asset.digest)
          throw new ContentError('Corrupt snapshot attachment', 409);
        const extension = path.extname(file).toLowerCase();
        res.setHeader(
          'Content-Type',
          MIME_TYPES[extension] || 'application/octet-stream'
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (sandboxed(extension))
          res.setHeader('Content-Security-Policy', HTML_SANDBOX_CSP);
        if (!INLINE(extension))
          res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Accept-Ranges', 'bytes');
        // Full, partial and unsatisfiable answers alike stay out of caches.
        res.setHeader('Cache-Control', 'no-store');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (range && (range[1] || range[2])) {
          const size = bytes.length;
          const start = range[1]
            ? Number(range[1])
            : Math.max(0, size - Number(range[2]));
          const end =
            range[1] && range[2]
              ? Math.min(Number(range[2]), size - 1)
              : size - 1;
          if (start >= size || start > end) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${size}`);
            res.end();
            return;
          }
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
          res.setHeader('Content-Length', end - start + 1);
          res.end(bytes.subarray(start, end + 1));
          return;
        }
        res.end(bytes);
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/offline-page',
      handler: async ({ res, url }) => {
        const matches = (await store.list()).filter(
          (page) => page.id === url.searchParams.get('id')
        );
        if (matches.length > 1)
          throw new ContentError('筆記識別碼重複，無法下載離線副本。', 409);
        const summary = matches[0];
        if (!summary || summary.deletedAt)
          throw new ContentError('Page not found', 404);
        const page = await store.read(summary.path);
        if (page.id !== summary.id)
          throw new ContentError('筆記位置已變更，請重新下載。', 409);
        let html = null;
        try {
          // Only this saved page. Do not snapshot linked databases or finance.
          html = renderPreview
            ? await renderPreview(page, { root: BLOG_DIR })
            : null;
        } catch {
          // Unsupported MDX remains readable as its original source.
        }
        const current = await store.read(summary.path);
        if (current.revision !== page.revision)
          throw new ContentError('筆記已變更，請重新下載離線副本。', 409);
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { post: detail(page), html });
        return;
      },
    },
    {
      method: 'GET',
      path: '/preview',
      handler: async ({ res, url }) => {
        if (!renderPreview) return PASS;
        const pageId = url.searchParams.get('page');
        const summary = (await store.list()).find((page) => page.id === pageId);
        if (!summary) throw new ContentError('Page not found', 404);
        const previewed = await store.read(summary.path);
        // Header fields come from the metadata a publish now would store, so
        // saved publish settings (date, title, tags…) show as they will go out.
        const state = await publications.status(previewed);
        const published = (state.publication ?? state.previousPublication)
          ?.metadata;
        const metadata = projectMetadata(previewed, {}, published ?? {});
        sendHtml(
          res,
          200,
          // The private preview shows every row of linked database views.
          await renderPreview(
            {
              ...previewed,
              frontmatter: { ...previewed.frontmatter, ...metadata },
              markdown: await snapshotDatabaseViews(previewed.markdown, {
                store,
                include: () => true,
              }),
            },
            {
              store,
              root: BLOG_DIR,
              finance,
              back: notesUrl(summary),
            }
          )
        );
        return;
      },
    },
  ];
}

/**
 * The public link check: published notes that link to unpublished ones.
 * Dispatched after the asset routes, where its `if` block stood.
 *
 * @param {Pick<RouteServices, 'store' | 'publications' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createPublicationCheckRoutes({
  store,
  publications,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/publication-check',
      handler: async ({ res }) => {
        const active = await publications.active();
        const ids = new Set(active.map((entry) => entry.pageId));
        const issues = [];
        for (const entry of active)
          for (const id of pageLinks(entry.data.markdown))
            if (!ids.has(id))
              issues.push(`${entry.exportPath}: unpublished link ${id}`);
        sendJson(res, 200, {
          publicCount: active.length,
          privateCount: (await store.list()).filter((page) => !ids.has(page.id))
            .length,
          issues,
        });
        return;
      },
    },
  ];
}
