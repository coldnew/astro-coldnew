// @ts-check
/** @import { ContentStore } from '../content/note-types' */
/** @import { createWorkspaceRegistry } from './workspace-registry.mjs' */
import {
  getBuiltinBlueprint,
  listBuiltinBlueprints,
  planBlueprint,
  validateBlueprint,
} from '../../src/lib/workspace-blueprints.ts';
import { workspaceFeatures } from '../../src/lib/workspace-features.ts';
import { ContentError } from '../content/content-errors.mjs';

export {
  BLANK_BLUEPRINT,
  BUILTIN_BLUEPRINTS,
  getBuiltinBlueprint,
  KNOWLEDGE_BASE_BLUEPRINT,
  LEETCODE_BLUEPRINT,
  listBuiltinBlueprints,
  PROJECT_PLANNER_BLUEPRINT,
  planBlueprint,
  READING_BLUEPRINT,
  remapBlueprintMarkdown,
  validateBlueprint,
} from '../../src/lib/workspace-blueprints.ts';

const slugify = (/** @type {unknown} */ value) =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'custom-blueprint';

/**
 * Service to manage, plan, instantiate, and export workspace blueprints.
 *
 * @param {{ store: ContentStore, workspaceRegistry: ReturnType<typeof createWorkspaceRegistry> }} services
 */
export function createBlueprintService({ store, workspaceRegistry }) {
  function list() {
    return listBuiltinBlueprints();
  }

  /** @param {unknown} id */
  function get(id) {
    const bp = getBuiltinBlueprint(/** @type {string} */ (id));
    if (!bp) {
      throw new ContentError(`找不到識別碼為 "${id}" 的工作區藍圖`, 404);
    }
    return bp;
  }

  /**
   * @param {{ blueprintId?: unknown, blueprint?: unknown, workspaceName?: unknown, workspaceId?: string }} request
   *   a request body
   */
  function plan({ blueprintId, blueprint, workspaceName, workspaceId }) {
    const bp = blueprint ? validateBlueprint(blueprint) : get(blueprintId);
    if (
      !workspaceName ||
      typeof workspaceName !== 'string' ||
      !workspaceName.trim()
    ) {
      throw new ContentError('工作區名稱為必填欄位', 400);
    }
    try {
      return planBlueprint(bp, { workspaceName, workspaceId });
    } catch (err) {
      throw new ContentError(/** @type {Error} */ (err).message, 400);
    }
  }

  /** @param {any} plan a blueprint plan from the request body, checked here */
  async function apply(plan) {
    if (!plan?.workspaceName || !plan.items || !plan.keyMap) {
      throw new ContentError('無效的工作區藍圖計畫 (Invalid plan)', 400);
    }

    // Step 1: Create or find workspace in workspaceRegistry
    let workspace;
    const existing = (await workspaceRegistry.list()).find(
      (w) => w.id === plan.workspaceId
    );

    if (existing) {
      workspace = await workspaceRegistry.update(existing.id, (current) => ({
        name: plan.workspaceName,
        home: plan.home,
        defaultTemplates: plan.defaultTemplates,
        // A blueprint adds its features; it never turns one off.
        features: workspaceFeatures([
          ...(current.features ?? []),
          ...(plan.features ?? []),
        ]),
      }));
    } else {
      workspace = await workspaceRegistry.create(plan.workspaceName, {
        id: plan.workspaceId,
        home: plan.home,
        defaultTemplates: plan.defaultTemplates,
        features: workspaceFeatures(plan.features),
      });
    }

    // Step 2: Instantiate pages
    const createdPages = [];
    for (const item of plan.items) {
      const frontmatter = {
        ...item.frontmatter,
        workspaceId: workspace.id,
        published: false, // Blueprints always create private pages
      };

      const defaultPath = store.workspaceLayout
        ? item.path
        : item.path || `${slugify(item.key)}-${workspace.id.slice(0, 8)}.mdx`;

      const saved = await store.save({
        ...(defaultPath ? { path: defaultPath } : {}),
        frontmatter,
        markdown: item.markdown,
        createId: item.id,
      });
      createdPages.push(saved);
    }

    return {
      workspace,
      createdPages,
    };
  }

  /**
   * @param {{ workspaceId?: unknown, id?: string, name?: string, icon?: string, description?: string }} request
   *   a request body
   */
  async function exportWorkspace({
    workspaceId,
    id,
    name,
    icon = '📁',
    description = '',
  }) {
    const workspace = await workspaceRegistry.require(workspaceId);
    const allPages = await store.list();
    const pages = allPages.filter(
      (p) => p.workspaceId === workspace.id && !p.deletedAt
    );

    const blueprintId = (id || slugify(name || workspace.name)).toLowerCase();
    if (!/^[a-z0-9-]{1,60}$/.test(blueprintId)) {
      throw new ContentError(
        '無效的藍圖識別碼，必須為小寫英文、數字或連字號',
        400
      );
    }

    // 1. Classify pages
    const dbPages = [];
    const templatePages = [];
    const regularPages = [];
    const dbIds = new Set();

    for (const page of pages) {
      if (page.frontmatter.database) {
        dbPages.push(page);
        dbIds.add(page.id);
      } else if (page.frontmatter.template) {
        templatePages.push(page);
      }
    }

    for (const page of pages) {
      if (!page.frontmatter.database && !page.frontmatter.template) {
        // Exclude data rows belonging to databases
        if (!page.parentId || !dbIds.has(page.parentId)) {
          regularPages.push(page);
        }
      }
    }

    // 2. Build reverse ID -> symbolic key map
    /** @type {Map<string, string>} */
    const idToKey = new Map();
    const databases = [];
    const templates = [];
    const blueprintPages = [];

    for (const page of dbPages) {
      const key = `db-${slugify(page.title)}`;
      idToKey.set(page.id, key);
    }

    for (const page of templatePages) {
      const key = `tpl-${slugify(page.title)}`;
      idToKey.set(page.id, key);
    }

    for (const page of regularPages) {
      const key = `page-${slugify(page.title)}`;
      idToKey.set(page.id, key);
    }

    // 3. Helper to rewrite markdown links & component attributes to $key:...
    /** @param {string} markdown */
    function rewriteContent(markdown) {
      if (!markdown) return '';
      let out = markdown;
      for (const [pageId, key] of idToKey.entries()) {
        // DatabaseView database="<id>"
        out = out.replaceAll(`database="${pageId}"`, `database="$key:${key}"`);
        // Markdown links [title](page:<id>)
        out = out.replaceAll(`(page:${pageId})`, `(page:$key:${key})`);
      }
      return out;
    }

    // 4. Extract databases
    for (const page of dbPages) {
      const schema = page.frontmatter.database;
      const key = idToKey.get(page.id);
      const rowTemplateKey = schema.rowTemplate
        ? idToKey.get(schema.rowTemplate)
        : undefined;

      databases.push({
        key,
        title: page.title,
        ...(page.frontmatter.icon ? { icon: page.frontmatter.icon } : {}),
        ...(rowTemplateKey ? { rowTemplateKey } : {}),
        properties: (schema.properties || []).map(
          (/** @type {object} */ p) => ({ ...p })
        ),
        views: (schema.views || []).map((/** @type {object} */ v) => ({
          ...v,
        })),
        ...(schema.defaults ? { defaults: { ...schema.defaults } } : {}),
      });
    }

    // 5. Extract templates
    for (const page of templatePages) {
      const key = idToKey.get(page.id);
      templates.push({
        key,
        title: page.title,
        ...(page.frontmatter.templateTitle
          ? { templateTitle: page.frontmatter.templateTitle }
          : {}),
        ...(page.frontmatter.icon ? { icon: page.frontmatter.icon } : {}),
        ...(page.frontmatter.properties
          ? { properties: { ...page.frontmatter.properties } }
          : {}),
        markdown: rewriteContent(page.markdown),
      });
    }

    // 6. Extract regular pages
    for (const page of regularPages) {
      const key = idToKey.get(page.id);
      const parentKey = page.parentId ? idToKey.get(page.parentId) : undefined;
      blueprintPages.push({
        key,
        title: page.title,
        ...(page.frontmatter.icon ? { icon: page.frontmatter.icon } : {}),
        ...(parentKey ? { parentKey } : {}),
        markdown: rewriteContent(page.markdown),
      });
    }

    // 7. Resolve home configuration
    const homeConfig = workspace.home || { mode: 'dashboard' };
    const homePageKey = homeConfig.pageId
      ? idToKey.get(homeConfig.pageId)
      : undefined;
    const pinnedKeys = (homeConfig.pinned || [])
      .map((/** @type {string} */ pid) => idToKey.get(pid))
      .filter(Boolean);

    const exported = {
      id: blueprintId,
      version: 1,
      name: name || workspace.name,
      icon,
      description,
      home: {
        mode: homeConfig.mode || 'dashboard',
        ...(homePageKey ? { pageKey: homePageKey } : {}),
        ...(pinnedKeys.length ? { pinnedKeys } : {}),
      },
      databases,
      templates,
      pages: blueprintPages,
      ...(workspaceFeatures(workspace.features).length
        ? { features: workspaceFeatures(workspace.features) }
        : {}),
    };

    return validateBlueprint(exported);
  }

  return {
    list,
    get,
    plan,
    apply,
    exportWorkspace,
  };
}
