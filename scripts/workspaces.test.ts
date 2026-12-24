import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content/content-store.mjs';
import { createWorkspaceApi } from './workspace/workspace-api.mjs';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'workspaces-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
  });
  const server = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const request = async (route: string, data?: unknown) => {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/workspace/${route}`,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }
    );
    return { status: response.status, data: await response.json() };
  };
  return { root, pages, api, request };
}

test('workspace definitions persist and page listings are scoped; legacy pages remain in Blog', async () => {
  const { root, pages, request } = await setup();
  await writeFile(
    path.join(pages, 'legacy.mdx'),
    '---\ntitle: Legacy\n---\nOriginal'
  );
  const raw = await readFile(path.join(pages, 'legacy.mdx'), 'utf8');
  expect(
    (await request('workspaces')).data.workspaces.map(
      (item: { id: string }) => item.id
    )
  ).toEqual(['personal', 'blog']);
  const project = await request('workspaces', { name: '研究專案' });
  expect(project.status).toBe(201);
  expect(project.data.workspace.publication).toBeNull();
  expect(
    JSON.parse(await readFile(path.join(root, 'workspaces.json'), 'utf8'))
      .workspaces
  ).toHaveLength(3);
  expect((await request('workspaces', { name: '研究專案' })).status).toBe(409);
  const personal = await request('page', {
    path: 'personal.mdx',
    frontmatter: { title: 'Personal' },
    markdown: 'Secret',
  });
  expect(personal.data.post.workspaceId).toBe('personal');
  await request('page', {
    path: 'project.mdx',
    frontmatter: { title: 'Project', workspaceId: project.data.workspace.id },
    markdown: 'Research',
  });
  expect(
    (await request('pages?workspace=personal')).data.posts.map(
      (item: { path: string }) => item.path
    )
  ).toEqual(['personal.mdx']);
  expect(
    (await request('pages?workspace=blog')).data.posts.map(
      (item: { path: string }) => item.path
    )
  ).toEqual(['legacy.mdx']);
  expect((await request('pages?workspace=missing')).status).toBe(404);
  expect(await readFile(path.join(pages, 'legacy.mdx'), 'utf8')).toBe(raw);
});

test('workspace moves preserve identity, source and publication URL; only Blog can publish', async () => {
  const { api, request } = await setup();
  let page = (
    await request('page', {
      path: 'stable.mdx',
      frontmatter: { title: 'Stable', workspaceId: 'personal' },
      markdown: 'Keep **source**',
    })
  ).data.post;
  expect(
    (await request('publish', { path: page.path, revision: page.revision }))
      .status
  ).toBe(400);
  const oldRevision = page.revision;
  page = (
    await request('transfer', {
      path: page.path,
      revision: page.revision,
      workspaceId: 'blog',
    })
  ).data.post;
  expect(page.workspaceId).toBe('blog');
  expect(page.markdown).toBe('Keep **source**');
  expect(await api.publications.active()).toHaveLength(0);
  expect(
    (
      await request('transfer', {
        path: page.path,
        revision: oldRevision,
        workspaceId: 'personal',
      })
    ).status
  ).toBe(409);
  const result = await request('publish', {
    path: page.path,
    revision: page.revision,
    publicationRevision: null,
    settings: { slug: 'permanent' },
  });
  expect(result.status).toBe(200);
  const snapshot = result.data.publication.snapshot;
  const originalId = page.id;
  page = (
    await request('transfer', {
      path: page.path,
      revision: page.revision,
      workspaceId: 'personal',
    })
  ).data.post;
  expect(page.id).toBe(originalId);
  expect(page.path).toBe('stable.mdx');
  expect((await api.publications.active())[0].snapshot).toBe(snapshot);
  expect((await api.publications.active())[0].url).toBe('/blog/permanent/');
  expect(
    (
      await request('publish', {
        path: page.path,
        revision: page.revision,
        publicationRevision: snapshot,
      })
    ).status
  ).toBe(400);
  expect(
    (
      await request('unpublish', {
        path: page.path,
        publicationRevision: snapshot,
      })
    ).status
  ).toBe(200);
  page = (
    await request('transfer', {
      path: page.path,
      revision: page.revision,
      workspaceId: 'blog',
    })
  ).data.post;
  const republished = await request('publish', {
    path: page.path,
    revision: page.revision,
    publicationRevision: null,
  });
  expect(republished.data.publication.url).toBe('/blog/permanent/');
});

test('hierarchy stays inside a workspace and transfer rejects children, stale revisions and unknown destinations', async () => {
  const { pages, request } = await setup();
  const store = createContentStore(pages);
  const parent = await store.save({
    path: 'parent.mdx',
    frontmatter: { title: 'Parent', workspaceId: 'personal' },
  });
  const child = await store.save({
    path: 'child.mdx',
    frontmatter: {
      title: 'Child',
      workspaceId: 'personal',
      parentId: parent.id,
    },
  });
  const target = await store.save({
    path: 'target.mdx',
    frontmatter: { title: 'Target', workspaceId: 'blog' },
  });
  expect(
    (
      await request('transfer', {
        path: parent.path,
        revision: parent.revision,
        workspaceId: 'blog',
      })
    ).status
  ).toBe(400);
  expect(
    (
      await request('page', {
        path: child.path,
        revision: child.revision,
        frontmatter: { workspaceId: 'blog' },
      })
    ).status
  ).toBe(400);
  expect(
    (
      await request('page', {
        path: child.path,
        revision: child.revision,
        frontmatter: { parentId: target.id },
      })
    ).status
  ).toBe(400);
  expect(
    (
      await request('move', {
        path: child.path,
        revision: child.revision,
        placement: 'inside',
        targetPath: target.path,
        targetRevision: target.revision,
      })
    ).status
  ).toBe(400);
  expect(
    (
      await request('transfer', {
        path: child.path,
        revision: child.revision,
        workspaceId: 'missing',
      })
    ).status
  ).toBe(404);
  const moved = await request('transfer', {
    path: child.path,
    revision: child.revision,
    workspaceId: 'blog',
  });
  expect(moved.status).toBe(200);
  expect(moved.data.post.frontmatter.parentId).toBeUndefined();
  expect((await store.read(parent.path)).revision).toBe(parent.revision);
  expect(
    (
      await request('transfer', {
        path: parent.path,
        revision: parent.revision,
        workspaceId: 'blog',
      })
    ).status
  ).toBe(200);
});

test('blueprints API supports listing, planning, applying and exporting blueprints', async () => {
  const { request } = await setup();

  // 1. List built-in blueprints
  const listRes = await request('blueprints');
  expect(listRes.status).toBe(200);
  expect(Array.isArray(listRes.data.blueprints)).toBe(true);
  expect(
    listRes.data.blueprints.some((b: { id: string }) => b.id === 'leetcode')
  ).toBe(true);

  // 2. Plan a blueprint instantiation
  const planRes = await request('blueprints/plan', {
    blueprintId: 'leetcode',
    workspaceName: '刷題工作區',
  });
  expect(planRes.status).toBe(200);
  expect(planRes.data.plan.workspaceName).toBe('刷題工作區');
  expect(planRes.data.plan.items.length).toBe(4);

  // 3. Apply the plan to create workspace and seed notes
  const applyRes = await request('blueprints/apply', {
    plan: planRes.data.plan,
  });
  expect(applyRes.status).toBe(201);
  expect(applyRes.data.workspace.name).toBe('刷題工作區');
  expect(applyRes.data.createdPages.length).toBe(4);
  for (const page of applyRes.data.createdPages) {
    expect(page.frontmatter.published).toBe(false);
  }

  // 4. Export the newly created workspace as a custom blueprint
  const exportRes = await request('blueprints/export', {
    workspaceId: applyRes.data.workspace.id,
    name: '我的刷題範本',
    icon: '💡',
    description: '從刷題工作區匯出的自訂藍圖',
  });
  expect(exportRes.status).toBe(200);
  expect(exportRes.data.blueprint.name).toBe('我的刷題範本');
  expect(exportRes.data.blueprint.databases.length).toBe(1);
  expect(exportRes.data.blueprint.templates.length).toBe(2);
  expect(exportRes.data.blueprint.pages.length).toBe(1);

  // 5. Test LeetCode endpoint validation
  const lcInvalidRes = await request('leetcode', { url: 'not-valid-url!@#' });
  expect(lcInvalidRes.status).toBe(400);

  // 6. Test LeetCode import endpoint validation
  const lcImportInvalidRes = await request('leetcode/import', {
    workspaceId: applyRes.data.workspace.id,
    url: 'invalid-url!@#',
  });
  expect(lcImportInvalidRes.status).toBe(400);
});
