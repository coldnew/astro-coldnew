import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace/workspace-api.mjs';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function setup() {
  const workspace = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'publish-commit-'))
  );
  cleanups.push(() => rm(workspace, { recursive: true, force: true }));
  const pages = path.join(workspace, 'pages');
  await mkdir(path.join(pages, 'blog'), { recursive: true });
  await writeFile(
    path.join(workspace, 'workspaces.json'),
    JSON.stringify({
      version: 1,
      workspaces: [{ id: 'blog', name: 'Blog', publication: 'blog' }],
    })
  );
  await writeFile(
    path.join(pages, 'blog', 'hello.mdx'),
    '---\nid: hello-id\nworkspaceId: blog\ntitle: Hello\n---\n\nPublic body.\n'
  );
  await writeFile(path.join(pages, 'blog', 'draft.mdx'), 'unrelated draft\n');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: workspace, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Publish test');
  git('config', 'user.email', 'publish@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('add', 'workspaces.json', 'pages/blog/hello.mdx');
  git('commit', '-qm', 'Initial');
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(workspace, 'publications', 'blog'),
    commitOnPublish: true,
  });
  cleanups.push(async () => api.close());
  const server = createServer((req, res) => {
    void api.handle(req, res, () => res.writeHead(404).end());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () => new Promise((resolve) => server.close(() => resolve(undefined)))
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  return { workspace, pages, git, origin: `http://127.0.0.1:${address.port}` };
}

test('publishing commits the note and publication files to the workspace repository, nothing else', async () => {
  const f = await setup();
  // Unrelated work: an edited tracked note's sibling, a staged file and an
  // untracked draft must all stay out of the publish commit.
  await writeFile(path.join(f.workspace, 'staged.txt'), 'staged elsewhere\n');
  f.git('add', '-f', 'staged.txt');
  const page = await (
    await fetch(
      `${f.origin}/api/workspace/page?path=${encodeURIComponent('blog/hello.mdx')}`
    )
  ).json();
  const response = await fetch(`${f.origin}/api/workspace/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: f.origin },
    body: JSON.stringify({
      path: 'blog/hello.mdx',
      revision: page.post.revision,
      publicationRevision: null,
      settings: {},
    }),
  });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(200);
  expect(result.commit, JSON.stringify(result.commit)).toMatchObject({
    state: 'committed',
  });
  expect(f.git('log', '-1', '--format=%s').trim()).toBe('publish: Hello');
  const files = f
    .git('show', '--name-only', '--format=', 'HEAD')
    .trim()
    .split('\n');
  expect(files).toContain('publications/blog/manifest.json');
  expect(
    files.some((file) => file.startsWith('publications/blog/snapshots/'))
  ).toBe(true);
  expect(files).not.toContain('staged.txt');
  // This test repository has no ignore rules; runtime locks still stay out.
  expect(files.some((file) => /sqlite|\.tmp$/.test(file))).toBe(false);
  expect(files).toContain('publications/blog/manifest.json');
  expect(files).not.toContain('pages/blog/draft.mdx');
  // The unrelated staged file is still staged, and the draft untracked.
  expect(f.git('diff', '--cached', '--name-only').trim()).toBe('staged.txt');
  expect(f.git('status', '--porcelain', '--', 'pages/blog/draft.mdx')).toMatch(
    /^\?\?/
  );

  const withdraw = await fetch(`${f.origin}/api/workspace/unpublish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: f.origin },
    body: JSON.stringify({
      path: 'blog/hello.mdx',
      publicationRevision: result.publication.snapshot,
    }),
  });
  const withdrawn = await withdraw.json();
  expect(withdraw.status, JSON.stringify(withdrawn)).toBe(200);
  expect(withdrawn.commit).toMatchObject({ state: 'committed' });
  expect(f.git('log', '-1', '--format=%s').trim()).toBe('unpublish: Hello');
});

test('without a workspace repository the publish still succeeds and reports why nothing was committed', async () => {
  const f = await setup();
  await rm(path.join(f.workspace, '.git'), { recursive: true, force: true });
  const page = await (
    await fetch(
      `${f.origin}/api/workspace/page?path=${encodeURIComponent('blog/hello.mdx')}`
    )
  ).json();
  const response = await fetch(`${f.origin}/api/workspace/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: f.origin },
    body: JSON.stringify({
      path: 'blog/hello.mdx',
      revision: page.post.revision,
      publicationRevision: null,
      settings: {},
    }),
  });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(200);
  expect(result.publication).toBeTruthy();
  expect(result.commit?.state).toBe('unavailable');
});
