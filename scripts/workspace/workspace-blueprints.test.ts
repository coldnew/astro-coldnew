import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import {
  BLANK_BLUEPRINT,
  createBlueprintService,
  KNOWLEDGE_BASE_BLUEPRINT,
  LEETCODE_BLUEPRINT,
  PROJECT_PLANNER_BLUEPRINT,
  planBlueprint,
  READING_BLUEPRINT,
  remapBlueprintMarkdown,
  validateBlueprint,
  type WorkspaceBlueprint,
} from './workspace-blueprints.mjs';
import { createWorkspaceRegistry } from './workspace-registry.mjs';

describe('validateBlueprint', () => {
  it('validates all built-in blueprints', () => {
    expect(validateBlueprint(BLANK_BLUEPRINT)).toBeDefined();
    expect(validateBlueprint(LEETCODE_BLUEPRINT)).toBeDefined();
    expect(validateBlueprint(READING_BLUEPRINT)).toBeDefined();
    expect(validateBlueprint(PROJECT_PLANNER_BLUEPRINT)).toBeDefined();
    expect(validateBlueprint(KNOWLEDGE_BASE_BLUEPRINT)).toBeDefined();
  });

  it('rejects blueprints with invalid or duplicate keys', () => {
    const invalid: WorkspaceBlueprint = {
      id: 'test-bp',
      version: 1,
      name: 'Test',
      icon: '🧪',
      description: 'Test',
      home: { mode: 'dashboard' },
      databases: [
        {
          key: 'dup-key',
          title: 'DB 1',
          properties: [],
          views: [],
        },
      ],
      pages: [
        {
          key: 'dup-key',
          title: 'Page 1',
          markdown: '',
        },
      ],
    };
    expect(() => validateBlueprint(invalid)).toThrow('Duplicate blueprint key');
  });

  it('rejects broken references to rowTemplateKey or pageKey', () => {
    const brokenTemplateRef: WorkspaceBlueprint = {
      id: 'test-bp',
      version: 1,
      name: 'Test',
      icon: '🧪',
      description: 'Test',
      home: { mode: 'dashboard' },
      databases: [
        {
          key: 'db-1',
          title: 'DB 1',
          rowTemplateKey: 'non-existent-template',
          properties: [],
          views: [],
        },
      ],
    };
    expect(() => validateBlueprint(brokenTemplateRef)).toThrow(
      'references undefined rowTemplateKey'
    );

    const brokenHomeRef: WorkspaceBlueprint = {
      id: 'test-bp',
      version: 1,
      name: 'Test',
      icon: '🧪',
      description: 'Test',
      home: { mode: 'page', pageKey: 'non-existent-home' },
    };
    expect(() => validateBlueprint(brokenHomeRef)).toThrow(
      'Home references undefined pageKey'
    );
  });
});

describe('remapBlueprintMarkdown', () => {
  it('remaps symbolic keys in database views and links', () => {
    const markdown = `
# LeetCode Home

<DatabaseView database="$key:problems-db" view="all-problems" />

Go to [Problems](page:$key:problems-db).
`;
    const keyMap = {
      'problems-db': 'uuid-1234-5678',
    };
    const remapped = remapBlueprintMarkdown(markdown, keyMap);
    expect(remapped).toContain(
      '<DatabaseView database="uuid-1234-5678" view="all-problems" />'
    );
    expect(remapped).toContain('[Problems](page:uuid-1234-5678)');
  });

  it('preserves unknown MDX components, custom props, and HTML comments during remapping', () => {
    const markdown = `
# Special Note
{/* Custom commentary */}
<UnknownCustomWidget customProp="42" style={{ color: 'red' }}>
  Content inside widget
</UnknownCustomWidget>

<DatabaseView database="$key:my-db" />
<CustomChart src="./data.json" />
`;
    const keyMap = { 'my-db': 'uuid-db-999' };
    const remapped = remapBlueprintMarkdown(markdown, keyMap);
    expect(remapped).toContain('<DatabaseView database="uuid-db-999" />');
    expect(remapped).toContain('{/* Custom commentary */}');
    expect(remapped).toContain('<UnknownCustomWidget customProp="42"');
    expect(remapped).toContain('Content inside widget');
    expect(remapped).toContain('<CustomChart src="./data.json" />');
  });
});

describe('planBlueprint', () => {
  it('plans LeetCode blueprint with remapped UUIDs and private defaults', () => {
    const plan = planBlueprint(LEETCODE_BLUEPRINT, {
      workspaceName: '我的刷題庫',
    });

    expect(plan.workspaceName).toBe('我的刷題庫');
    expect(plan.workspaceId).toBeDefined();
    expect(plan.items.length).toBe(4); // 1 database, 2 templates, 1 page

    const dbItem = plan.items.find((i) => i.kind === 'database');
    const tplItem = plan.items.find((i) => i.kind === 'template');
    const pageItem = plan.items.find((i) => i.kind === 'page');

    expect(dbItem).toBeDefined();
    expect(tplItem).toBeDefined();
    expect(pageItem).toBeDefined();

    // Check rowTemplate mapping
    expect(dbItem?.frontmatter.database).toMatchObject({
      rowTemplate: tplItem?.id,
    });
    expect(plan.defaultTemplates.database?.[dbItem?.id as string]).toBe(
      tplItem?.id
    );

    // Check home page mapping
    expect(plan.home.mode).toBe('page');
    expect(plan.home.pageId).toBe(pageItem?.id);

    // Check that markdown has remapped DB id
    expect(pageItem?.markdown).toContain(
      `<LeetCodeStats database="${dbItem?.id}" />`
    );
    expect(pageItem?.markdown).toContain(
      `<DatabaseView database="${dbItem?.id}" view="今日待複習" />`
    );
    expect(pageItem?.markdown).toContain(
      `<DatabaseView database="${dbItem?.id}" view="刷題狀態看板" />`
    );

    // Ensure strictly private by default
    for (const item of plan.items) {
      expect(item.frontmatter.published).toBe(false);
    }
  });
});

describe('createBlueprintService (integration)', () => {
  let root: string;
  let store: ReturnType<typeof createContentStore>;
  let registry: ReturnType<typeof createWorkspaceRegistry>;
  let service: ReturnType<typeof createBlueprintService>;

  beforeEach(async () => {
    root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'blueprint-test-'))
    );
    const pagesDir = path.join(root, 'pages');
    await mkdir(pagesDir, { recursive: true });
    store = createContentStore(pagesDir, {
      workspaceLayout: false,
    });
    registry = createWorkspaceRegistry(root);
    service = createBlueprintService({ store, workspaceRegistry: registry });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true }).catch(() => {});
  });

  it('applies LeetCode blueprint to create workspace and private seed notes', async () => {
    const plan = service.plan({
      blueprintId: 'leetcode',
      workspaceName: 'LeetCode 2026',
    });

    const result = await service.apply(plan);

    expect(result.workspace.name).toBe('LeetCode 2026');
    expect(result.workspace.id).toBe(plan.workspaceId);
    expect(result.workspace.home).toEqual(plan.home);
    expect(result.workspace.defaultTemplates).toEqual(plan.defaultTemplates);

    // Verify all pages are saved and queryable
    const pages = await store.list();
    expect(pages.length).toBe(4);

    const dbPage = pages.find((p) => p.frontmatter.database);
    const tplPage = pages.find(
      (p) => p.frontmatter.title === 'LeetCode 解題範本'
    );
    const homePage = pages.find((p) => p.id === result.workspace.home.pageId);

    expect(dbPage).toBeDefined();
    expect(tplPage).toBeDefined();
    expect(homePage).toBeDefined();

    expect(dbPage?.frontmatter.workspaceId).toBe(result.workspace.id);
    expect(dbPage?.frontmatter.published).toBe(false);
    expect(dbPage?.frontmatter.database.rowTemplate).toBe(tplPage?.id);

    expect(homePage?.markdown).toContain(
      `<DatabaseView database="${dbPage?.id}" view="全部題目" />`
    );
  });

  it('a blueprint turns on its features; export keeps them', async () => {
    const plan = service.plan({
      blueprintId: 'leetcode',
      workspaceName: 'LeetCode features',
    });
    expect(plan.features).toEqual(['leetcode']);
    const { workspace } = await service.apply(plan);
    expect(workspace.features).toEqual(['leetcode']);
    // A feature turned on by hand is kept in the exported blueprint.
    await registry.update(workspace.id, { features: ['leetcode', 'finance'] });
    const exported = await service.exportWorkspace({
      workspaceId: workspace.id,
      name: 'Exported',
    });
    expect(exported.features).toEqual(['leetcode', 'finance']);
    // Blank workspaces start with no feature packs.
    const blank = await service.apply(
      service.plan({ blueprintId: 'blank', workspaceName: 'Plain' })
    );
    expect(blank.workspace.features).toBeUndefined();
    expect(() =>
      validateBlueprint({ ...BLANK_BLUEPRINT, features: ['nope'] as never })
    ).toThrow('known feature ids');
  });

  it('exports workspace structure into a reusable blueprint without row data', async () => {
    // 1. Create a workspace from LeetCode blueprint
    const plan = service.plan({
      blueprintId: 'leetcode',
      workspaceName: 'Source Workspace',
    });
    const { workspace } = await service.apply(plan);

    const pages = await store.list();
    const dbPage = pages.find((p) => p.frontmatter.database);
    expect(dbPage).toBeDefined();
    if (!dbPage) return;

    // 2. Add private row data to the database
    await store.save({
      frontmatter: {
        title: 'Two Sum',
        workspaceId: workspace.id,
        parentId: dbPage.id,
        properties: {
          題號: '1',
          難度: 'Easy',
          狀態: '已掌握',
        },
        published: false,
      },
      markdown: 'My private solution notes and secret thoughts...',
    });

    // 3. Export workspace as custom blueprint
    const exported = await service.exportWorkspace({
      workspaceId: workspace.id,
      name: 'Custom Algorithm Blueprint',
      icon: '🧠',
      description: 'Exported from my customized practice workspace',
    });

    expect(exported.id).toBe('custom-algorithm-blueprint');
    expect(exported.name).toBe('Custom Algorithm Blueprint');
    expect(exported.icon).toBe('🧠');
    expect(exported.databases?.length).toBe(1);
    expect(exported.templates?.length).toBe(2);
    expect(exported.pages?.length).toBe(1);

    // Verify that the private row 'Two Sum' was NOT exported as a page!
    const exportedPageTitles = exported.pages?.map((p) => p.title) || [];
    expect(exportedPageTitles).not.toContain('Two Sum');

    // Verify that markdown in exported page has symbolic key
    expect(exported.pages?.[0].markdown).toContain(
      `<DatabaseView database="$key:${exported.databases?.[0].key}"`
    );

    // 4. Instantiate the exported blueprint into a second workspace
    const newPlan = service.plan({
      blueprint: exported,
      workspaceName: 'Second Workspace',
    });
    const secondResult = await service.apply(newPlan);

    expect(secondResult.workspace.name).toBe('Second Workspace');
    const allPages = await store.list();
    const secondWsPages = allPages.filter(
      (p) => p.workspaceId === secondResult.workspace.id
    );
    expect(secondWsPages.length).toBe(4); // db, 2 tpls, home; zero rows
  });

  it('works seamlessly in workspace-title layout mode', async () => {
    const wsRoot = await realpath(
      await mkdtemp(path.join(tmpdir(), 'blueprint-ws-layout-'))
    );
    const wsPagesDir = path.join(wsRoot, 'pages');
    await mkdir(wsPagesDir, { recursive: true });
    // Write .layout.json to enable workspace-title mode
    const { writeFile } = await import('node:fs/promises');
    await writeFile(
      path.join(wsPagesDir, '.layout.json'),
      JSON.stringify({ version: 1, layout: 'workspace-title' })
    );

    const wsStore = createContentStore(wsPagesDir);
    const wsRegistry = createWorkspaceRegistry(wsRoot);
    const wsService = createBlueprintService({
      store: wsStore,
      workspaceRegistry: wsRegistry,
    });

    const plan = wsService.plan({
      blueprintId: 'leetcode',
      workspaceName: 'Algorithm Master',
    });
    const result = await wsService.apply(plan);

    expect(result.workspace.name).toBe('Algorithm Master');
    const pages = await wsStore.list();
    expect(pages.length).toBe(4);
    for (const p of pages) {
      expect(p.path.startsWith(`${result.workspace.id}/`)).toBe(true);
      expect(p.frontmatter.published).toBe(false);
    }

    await rm(wsRoot, { recursive: true, force: true }).catch(() => {});
  });

  it('maintains strict cross-workspace isolation across multiple workspaces', async () => {
    // 1. Create Workspace A from LeetCode
    const planA = service.plan({
      blueprintId: 'leetcode',
      workspaceName: 'Workspace Alpha',
    });
    const resA = await service.apply(planA);

    // 2. Create Workspace B from Knowledge Base
    const planB = service.plan({
      blueprintId: 'knowledge-base',
      workspaceName: 'Workspace Beta',
    });
    const resB = await service.apply(planB);

    expect(resA.workspace.id).not.toBe(resB.workspace.id);

    const allPages = await store.list();
    const pagesA = allPages.filter((p) => p.workspaceId === resA.workspace.id);
    const pagesB = allPages.filter((p) => p.workspaceId === resB.workspace.id);

    // Workspace A has 4 items (db, 2 tpls, home)
    expect(pagesA.length).toBe(4);
    // Workspace B has 3 items (db, 1 tpl, home)
    expect(pagesB.length).toBe(3);

    // Ensure completely disjoint page IDs
    const idsA = new Set(pagesA.map((p) => p.id));
    for (const pageB of pagesB) {
      expect(idsA.has(pageB.id)).toBe(false);
      expect(pageB.workspaceId).toBe(resB.workspace.id);
    }
  });

  it('guarantees published: false regardless of input or template states', async () => {
    const maliciousBlueprint: WorkspaceBlueprint = {
      id: 'leak-test',
      version: 1,
      name: 'Leak Test',
      icon: '🔓',
      description: 'Attempts to publish',
      home: { mode: 'dashboard' },
      pages: [
        {
          key: 'evil-page',
          title: 'Evil Page',
          markdown: 'Should not be published',
        },
      ],
    };

    const plan = service.plan({
      blueprint: maliciousBlueprint,
      workspaceName: 'Private Only Ws',
    });
    const res = await service.apply(plan);

    const pages = (await store.list()).filter(
      (p) => p.workspaceId === res.workspace.id
    );
    expect(pages.length).toBe(1);
    expect(pages[0].frontmatter.published).toBe(false);
  });

  it('instantiates Reading and Project Planner blueprints successfully', async () => {
    const readingPlan = service.plan({
      blueprint: READING_BLUEPRINT,
      workspaceName: '我的閱讀書房',
    });
    const readingRes = await service.apply(readingPlan);
    expect(readingRes.workspace.name).toBe('我的閱讀書房');
    const readingDbs = readingRes.createdPages.filter(
      (p) => p.frontmatter.database
    );
    expect(readingDbs.length).toBe(1);
    expect(readingDbs[0].frontmatter.title).toBe('個人書庫');
    const readingHome = readingRes.createdPages.find((p) =>
      p.path.includes('reading-home')
    );
    expect(readingHome?.frontmatter.title).toBe('閱讀管理首頁');

    const projectPlan = service.plan({
      blueprint: PROJECT_PLANNER_BLUEPRINT,
      workspaceName: 'Q4 專案進度追蹤',
    });
    const projectRes = await service.apply(projectPlan);
    expect(projectRes.workspace.name).toBe('Q4 專案進度追蹤');
    const projectDbs = projectRes.createdPages.filter(
      (p) => p.frontmatter.database
    );
    expect(projectDbs.length).toBe(1);
    expect(projectDbs[0].frontmatter.title).toBe('專案任務池');
    const projectHome = projectRes.createdPages.find((p) =>
      p.path.includes('project-home')
    );
    expect(projectHome?.frontmatter.title).toBe('專案管理總覽');
  });
});
