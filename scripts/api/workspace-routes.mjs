// @ts-check
/** @import { RouteServices } from './route-services' */

import {
  FEATURE_TEMPLATES,
  featureTemplatePage,
  missingFeatureTemplates,
} from '../../src/lib/feature-templates.ts';
import {
  partialPageDefaults,
  sidebarSections,
} from '../../src/lib/note-preferences.ts';
import {
  isPrivateWorkspace,
  workspaceFeatures,
} from '../../src/lib/workspace-features.ts';
import { parseAiProfile } from '../ai-profile.mjs';
import { ContentError } from '../content-store.mjs';
import { applyNotionImport, planNotionImport } from '../notion-importer.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Workspace routes: listing, creating and configuring workspaces,
 * blueprints, Notion imports and moving a page to another workspace.
 *
 * @param {Pick<RouteServices, 'workspaces' | 'blueprints' | 'store' | 'databases' | 'BLOG_DIR' | 'parseZipUpload' | 'detail' | 'withSource' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createWorkspaceRoutes({
  workspaces,
  blueprints,
  store,
  databases,
  BLOG_DIR,
  parseZipUpload,
  detail,
  withSource,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/workspaces',
      handler: async ({ res }) => {
        sendJson(res, 200, {
          workspaces: await workspaces.list(),
          noteLayout: store.workspaceLayout ? 'workspace' : 'flat',
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/workspaces',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 201, {
          workspace: await withSource(() => workspaces.create(payload.name)),
        });
        return;
      },
    },
    // Preferences shared by every browser: start page, calendar, layout…
    {
      method: 'GET',
      path: '/api/cms/preferences',
      handler: async ({ res }) => {
        sendJson(res, 200, { preferences: await workspaces.preferences() });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/preferences',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, {
          preferences: await withSource(() =>
            workspaces.savePreferences(payload)
          ),
        });
        return;
      },
    },
    // A workspace's own settings: name, feature packs, and the new-page
    // layout and sidebar items when they differ from the preferences
    // (null clears an override). Only the fields given change.
    {
      method: 'POST',
      path: '/api/cms/workspaces/settings',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        /** @type {Record<string, unknown>} */
        const patch = {};
        if ('name' in payload) {
          const name =
            typeof payload.name === 'string' ? payload.name.trim() : '';
          if (!name || name.length > 80)
            throw new ContentError(
              'Workspace name must contain 1–80 characters'
            );
          patch.name = name;
        }
        if ('features' in payload) {
          if (!Array.isArray(payload.features))
            throw new ContentError('features must be a list');
          const features = workspaceFeatures(payload.features);
          if (features.length !== new Set(payload.features).size)
            throw new ContentError('Unknown workspace feature');
          // Finance is private: never on a workspace that publishes, and a
          // finance workspace stays one, so its notes never leave for Blog.
          const current = await workspaces.require(String(payload.id));
          const had = workspaceFeatures(current.features).includes('finance');
          if (features.includes('finance') && current.publication)
            throw new ContentError(
              '發布用的工作區不能開啟理財；理財資料只放在私人工作區'
            );
          if (had && !features.includes('finance'))
            throw new ContentError(
              '理財工作區不能關閉理財，以免其中的筆記移到可發布的工作區'
            );
          patch.features = features;
        }
        if ('private' in payload) {
          if (typeof payload.private !== 'boolean')
            throw new ContentError('private must be true or false');
          const current = await workspaces.require(String(payload.id));
          if (payload.private && current.publication)
            throw new ContentError('發布用的工作區不能設為私人');
          // Once private, always private: otherwise its notes could leave.
          if (!payload.private && isPrivateWorkspace(current))
            throw new ContentError(
              '私人工作區不能改回一般，以免其中的筆記移到可發布的工作區'
            );
          patch.private = payload.private || undefined;
        }
        if ('pageDefaults' in payload) {
          const given = payload.pageDefaults;
          const layout = partialPageDefaults(given);
          if (
            given !== null &&
            (typeof given !== 'object' ||
              Object.keys(layout).length !==
                Object.keys(/** @type {object} */ (given)).length)
          )
            throw new ContentError('Invalid page layout');
          patch.pageDefaults =
            given === null || !Object.keys(layout).length ? undefined : layout;
        }
        if ('sidebarHidden' in payload) {
          const given = payload.sidebarHidden;
          if (given !== null && !Array.isArray(given))
            throw new ContentError('sidebarHidden must be a list');
          const sections = sidebarSections(given);
          if (given && sections.length !== new Set(given).size)
            throw new ContentError('Unknown sidebar section');
          patch.sidebarHidden = given === null ? undefined : sections;
        }
        if ('ai' in payload) {
          // The workspace's model and instructions; null goes back to the server's.
          try {
            patch.ai = parseAiProfile(payload.ai) ?? undefined;
          } catch (error) {
            throw new ContentError(
              error instanceof Error ? error.message : 'Invalid AI settings'
            );
          }
        }
        if (!Object.keys(patch).length)
          throw new ContentError('Nothing to change');
        sendJson(res, 200, {
          workspace: await withSource(() =>
            workspaces.update(String(payload.id), patch)
          ),
        });
        return;
      },
    },
    // A feature pack's templates: how many this workspace has, and adding
    // the missing ones (each once, by templateKey) once the feature is on.
    {
      method: 'GET',
      path: '/api/cms/workspaces/templates',
      handler: async ({ res, url }) => {
        const id = url.searchParams.get('id') ?? '';
        const pages = await store.list();
        /** @type {Record<string, { total: number, missing: number }>} */
        const features = {};
        for (const [feature, templates] of Object.entries(FEATURE_TEMPLATES))
          features[feature] = {
            total: templates.length,
            missing: missingFeatureTemplates(
              /** @type {keyof typeof FEATURE_TEMPLATES} */ (feature),
              id,
              pages
            ).length,
          };
        sendJson(res, 200, { features });
      },
    },
    {
      method: 'POST',
      path: '/api/cms/workspaces/templates',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const [feature] = workspaceFeatures([payload.feature]);
        if (!feature) throw new ContentError('Unknown workspace feature');
        const workspace = (await workspaces.list()).find(
          (item) => item.id === payload.id
        );
        if (!workspace) throw new ContentError('Workspace not found', 404);
        if (!workspaceFeatures(workspace.features).includes(feature))
          throw new ContentError('Turn the feature on first', 409);
        const created = await withSource(async () => {
          const missing = missingFeatureTemplates(
            feature,
            workspace.id,
            await store.list()
          );
          const saved = [];
          for (const template of missing) {
            const page = featureTemplatePage(template, workspace.id);
            saved.push(
              await store.save({
                ...(store.workspaceLayout
                  ? {}
                  : {
                      path: `${template.key}-${workspace.id.slice(0, 8)}.mdx`,
                    }),
                ...page,
              })
            );
          }
          return saved;
        });
        sendJson(res, 200, {
          created: created.map((page) => ({
            id: page.id,
            title: page.frontmatter.title,
          })),
        });
      },
    },
    {
      method: 'GET',
      path: '/api/cms/blueprints',
      handler: async ({ res }) => {
        sendJson(res, 200, {
          blueprints: blueprints.list(),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/blueprints/plan',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, {
          plan: blueprints.plan(payload),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/blueprints/apply',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(() => blueprints.apply(payload.plan));
        sendJson(res, 201, {
          workspace: result.workspace,
          createdPages: result.createdPages.map(detail),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/blueprints/export',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, {
          blueprint: await withSource(() =>
            blueprints.exportWorkspace(payload)
          ),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) =>
        pathname === '/api/cms/notion/plan' ||
        pathname === '/api/workspace/notion/plan',
      handler: async ({ req, res }) => {
        const { zipBuffer } = await parseZipUpload(req);
        const plan = await planNotionImport(zipBuffer);
        sendJson(res, 200, { plan });
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) =>
        pathname === '/api/cms/notion/apply' ||
        pathname === '/api/workspace/notion/apply',
      handler: async ({ req, res, url }) => {
        const { zipBuffer, options } = await parseZipUpload(req);
        const queryOptions = Object.fromEntries(url.searchParams);
        const result = await withSource(() =>
          applyNotionImport(store, databases, zipBuffer, {
            targetDirectory: BLOG_DIR,
            workspaceId:
              options.workspaceId || queryOptions.workspace || 'blog',
            ...options,
            ...queryOptions,
          })
        );
        sendJson(res, 200, { result });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/transfer',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const target = await workspaces.require(payload.workspaceId);
        // A private (or 理財) workspace's notes only go to private ones, so
        // they never reach a workspace that publishes, even via another.
        const source = await workspaces.require(
          (await store.read(payload.path)).workspaceId
        );
        if (isPrivateWorkspace(source) && !isPrivateWorkspace(target))
          throw new ContentError(
            '私人工作區的筆記只能移到其他私人工作區，不會進入可發布的工作區',
            403
          );
        if (payload.withChildren !== true) {
          sendJson(res, 200, { post: detail(await store.transfer(payload)) });
          return;
        }
        // The page and every page under it, keeping their tree: leaves
        // move first (a page with children cannot change workspace), then
        // each child is put back under its parent.
        const result = await withSource(async () => {
          const pages = await store.list();
          const root = pages.find((page) => page.path === payload.path);
          if (!root) throw new ContentError('Page not found', 404);
          if (root.revision !== payload.revision)
            throw new ContentError('Document changed on disk.', 409);
          /** @type {typeof pages} */
          const order = [];
          const visit = (/** @type {(typeof pages)[number]} */ page) => {
            for (const child of pages.filter(
              (item) => item.parentId === page.id
            )) {
              if (child.deletedAt)
                throw new ContentError(
                  `「${child.title || '未命名'}」在垃圾桶裡；請先還原或永久刪除，再移動這一頁`,
                  409
                );
              visit(child);
            }
            order.push(page);
          };
          visit(root);
          /** @type {Map<string, Awaited<ReturnType<typeof store.transfer>>>} */
          const moved = new Map();
          for (const page of order)
            moved.set(
              page.id,
              await store.transfer({
                path: page.path,
                revision: page.revision,
                workspaceId: payload.workspaceId,
              })
            );
          for (const page of order) {
            if (page === root) continue;
            const current = /** @type {any} */ (moved.get(page.id));
            moved.set(
              page.id,
              await store.save({
                path: current.path,
                revision: current.revision,
                frontmatter: {
                  parentId: page.parentId,
                  order: page.order,
                  position: page.position ?? null,
                },
              })
            );
          }
          // The root is the last page moved, so it is always in the map.
          const post =
            /** @type {NonNullable<ReturnType<typeof moved.get>>} */ (
              moved.get(root.id)
            );
          return { post, count: order.length };
        });
        sendJson(res, 200, {
          post: detail(result.post),
          moved: result.count,
        });
        return;
      },
    },
  ];
}
